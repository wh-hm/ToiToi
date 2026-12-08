import { prisma } from "@/lib/prisma";
import { Space } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { deleteImages } from "./StorageService";

export type Tx = Omit<Prisma.TransactionClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

const SPACE_TYPE_MAP: Record<number, string> = {
  1: "CHAT",
  2: "TASK",
  3: "QUESTION",
};

// 共通のアクセス条件（作成者 OR グループメンバー OR 招待承認済み）
const buildSpaceAccessCondition = (userId: string) => ({
  OR: [
    { user_id: userId },
    { groups: { some: { user_id: userId, delete_flag: 0 } } },
    { invitations: { some: { invitee_id: userId, status: 1, delete_flag: 0 } } },
  ],
});

// 概要：ユーザーに紐づく有効なスペース一覧を取得する
export async function getSpaces(
  userId: string,
  isArchived?: number | null,
  spaceType?: number | null
): Promise<Space[]> {
  return await prisma.space.findMany({
    where: {
      delete_flag: 0,
      ...buildSpaceAccessCondition(userId),
      ...(isArchived != null && { is_archived: isArchived }),
      ...(spaceType != null && { space_type: spaceType }),
    },
  });
}

// スペースが生きているかどうかの確認
export async function getSpaceCheck(userId: string, spaceId: number): Promise<Space | null> {
  const space = await prisma.space.findFirst({
    where: {
      id: spaceId,
      ...buildSpaceAccessCondition(userId),
    },
  });
  if (!space) {
    return null;
  }
  return space;
}

// スペース名取得
export async function getSpaceName(userId: string, spaceId: number): Promise<string> {
  const space = await prisma.space.findFirst({
    where: {
      id: spaceId,
      delete_flag: 0,
      ...buildSpaceAccessCondition(userId),
    },
  });
  if (!space) throw new Error("指定されたスペースが見つかりません。");
  return space.name;
}

// 概要：スペースの登録
export async function registerSpace(
  userId: string, name: string, spaceType: number, favoriteFlag: number, isArchived: number
): Promise<Space> {
  return await prisma.space.create({
    data: { user_id: userId, name, space_type: spaceType, delete_flag: 0, favorite_flag: favoriteFlag, is_archived: isArchived },
  });
}

// 概要：スペースの変更
export async function updateSpace(
  id: number, name: string, userId: string, favoriteFlag?: number | null, isArchived?: number | null
): Promise<Space> {
  return await prisma.space.update({
    where: { id, user_id: userId, delete_flag: 0 },
    data: {
      name,
      ...(favoriteFlag != null && { favorite_flag: favoriteFlag }),
      ...(isArchived != null && { is_archived: isArchived }),
    },
  });
}

// 概要：スペース削除（論理削除 ＋ 参加メンバーへの通知作成）
export async function deleteSpace(
  spaceId: number, spaceType: string, userId: string, tx?: Tx
): Promise<boolean> {
  const db = tx || prisma;

  const targetSpace = await db.space.findUnique({
    where: { id: spaceId },
    select: {
      id: true,
      name: true,
      space_type: true,
      user_id: true,
      groups: {
        where: { delete_flag: 0 },
        select: { user_id: true },
      },
      invitations: {
        where: { status: 1, delete_flag: 0 },
        select: { invitee_id: true },
      },
    },
  });
  if (!targetSpace) return false;

  if (spaceType === 'CHAT') {
    await deleteSpaceChat(spaceId, userId, db);
  } else if (spaceType === 'TASK') {
    await deleteSpaceTask(spaceId, userId, db);
  } else if (spaceType === 'QUESTION') {
    await deleteSpaceQuestion(spaceId, userId, db);
  } else {
    return false;
  }

  // 参加メンバー（グループ所属 ＋ 承認済み招待）からオーナー自身を除外
  const memberIds = Array.from(
    new Set([
      ...targetSpace.groups.map((g) => g.user_id),
      ...targetSpace.invitations.map((inv) => inv.invitee_id),
    ])
  ).filter((memberId) => memberId !== userId);

  // 参加メンバーがいる場合、削除通知を一括登録
  if (memberIds.length > 0) {
    const owner = await db.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    const ownerName = owner?.username || "オーナー";
    const message = `${ownerName}さんがスペース「${targetSpace.name}」を削除しました。`.slice(0, 255);

    await db.notification.createMany({
      data: memberIds.map((memberId) => ({
        user_id: memberId,
        sender_id: userId,
        type: 2,
        related_id: 0,
        space_id: spaceId,
        space_type: targetSpace.space_type,
        content: message,
        is_read: 0,
        delete_flag: 0,
      })),
    });
  }

  // スペース本体・グループ所属・未対応招待をまとめて論理削除
  await db.space.update({
    where: { id: spaceId },
    data: {
      delete_flag: 1,
      groups: {
        updateMany: {
          where: { delete_flag: 0 },
          data: { delete_flag: 1 },
        },
      },
      invitations: {
        updateMany: {
          where: { status: 0, delete_flag: 0 },
          data: { delete_flag: 1 },
        },
      },
    },
  });

  return true;
}

// 概要：スペース一括削除、質問一括削除、チャット一括削除、タスク一括削除
export async function deleteSpaces(userId: string, spaceType: string, tx?: Tx): Promise<boolean> {
  const db = tx || prisma;
  const typeMapping: Record<string, number> = { "CHAT": 1, "TASK": 2, "QUESTION": 3 };

  const whereClause: Prisma.SpaceWhereInput = {
    user_id: userId,
    delete_flag: 0,
    ...(spaceType !== "ALL" && { space_type: typeMapping[spaceType] }),
  };

  const spaces = await db.space.findMany({ where: whereClause, select: { id: true, space_type: true } });
  if (spaces.length === 0) {
    return false;
  }

  await Promise.all(spaces.map(space => {
    const stringType = spaceType === "ALL"
      ? (Object.keys(typeMapping).find(k => typeMapping[k] === space.space_type) || "UNKNOWN")
      : spaceType;
    return deleteSpace(space.id, stringType, userId, db);
  }));

  return true;
}

// 概要：スペースチャット一括削除
export async function deleteSpaceChat(spaceId: number, userId: string, tx?: Tx): Promise<boolean> {
  const db = tx || prisma;

  // 1. 削除対象の画像IDを先に特定
  const chats = await db.chat.findMany({
    where: { space_id: spaceId, user_id: userId, delete_flag: 0 },
    select: { id: true, image_id: true }
  });

  if (chats.length === 0) return false;

  const imageIds = chats.map(c => c.image_id).filter((id): id is number => id !== null);

  // 2. 画像の物理削除を実行 (別関数を呼ぶ)
  if (imageIds.length > 0) {
    await deleteImages(imageIds);
  }

  // 3. チャット本体を論理削除
  await db.chat.updateMany({
    where: { id: { in: chats.map(c => c.id) } },
    data: { delete_flag: 1 }
  });

  return true;
}


export async function deleteSpaceTask(spaceId: number, userId: string, tx?: Tx): Promise<boolean> {
  const db = tx || prisma;
  const result = await db.task.updateMany({
    where: { space_id: spaceId, user_id: userId, delete_flag: 0 },
    data: { delete_flag: 1 },
  });
  if (result.count === 0) {
    return false;
  }
  return true;
}


export async function deleteSpaceQuestion(spaceId: number, userId: string, tx?: Tx): Promise<boolean> {
  const db = tx || prisma;
  // 1. 質問を取得
  const questions = await db.question.findMany({
    where: { space_id: spaceId, user_id: userId, delete_flag: 0 },
    select: { id: true }
  });
  if (questions.length === 0) return false;
  const qIds = questions.map(q => q.id);
  // 2. 紐付く画像IDを特定
  const questionChats = await db.questionChats.findMany({
    where: { question_id: { in: qIds } },
    select: { image_id: true }
  });
  const imageIds = questionChats.map(c => c.image_id).filter((id): id is number => id !== null);
  // 3. 【重要】画像を物理削除（R2削除 + DBレコード削除）
  if (imageIds.length > 0) {
    await deleteImages(imageIds);
  }
  // 4. 本体を論理削除
  await db.question.updateMany({ where: { id: { in: qIds } }, data: { delete_flag: 1 } });
  await db.questionChats.updateMany({ where: { question_id: { in: qIds } }, data: { delete_flag: 1 } });

  return true;
}

/**
- メソッド名称：deleteArchives
- 概要：アーカイブ一括削除
 */
export async function deleteArchives(userId: string, tx?: Tx): Promise<boolean> {
  const db = tx || prisma;
  const archivedSpaces = await getSpaces(userId, 1, null);
  if (archivedSpaces.length === 0) {
    return false;
  }

  await Promise.all(archivedSpaces.map(space => {
    const typeString = SPACE_TYPE_MAP[space.space_type] || "UNKNOWN";
    return deleteSpace(space.id, typeString, userId, db);
  }));
  return true;
}