import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { deleteImages } from "@/services/StorageService";

export type LeaveGroupResult =
  | { ok: true }
  | {
      ok: false;
      reason: "SPACE_NOT_FOUND" | "OWNER_CANNOT_LEAVE" | "NOT_A_MEMBER";
    };

/**
 * 共有スペースからの退会処理
 * 呼び出し元で prisma.$transaction(...) から tx を渡すことを推奨
 */
export async function leaveGroup(
  spaceId: number,
  userId: string,
  tx?: Prisma.TransactionClient
): Promise<LeaveGroupResult> {
  const db = tx ?? prisma;

  // 1. 対象スペース確認
  const space = await db.space.findFirst({
    where: { id: spaceId, delete_flag: 0 },
    select: { id: true, space_type: true, user_id: true },
  });
  if (!space) {
    return { ok: false, reason: "SPACE_NOT_FOUND" };
  }

  // 2. スペース作成者（オーナー）は退会不可（スペース削除を使用）
  if (space.user_id === userId) {
    return { ok: false, reason: "OWNER_CANNOT_LEAVE" };
  }

  // 3. 所属情報確認
  const membership = await db.group.findFirst({
    where: { space_id: spaceId, user_id: userId, delete_flag: 0 },
    select: { id: true },
  });
  if (!membership) {
    return { ok: false, reason: "NOT_A_MEMBER" };
  }

  const candidateImageIds = new Set<number>();

  // 4. スペース種別ごとの関連データ論理削除
  if (space.space_type === 1) {
    // --- CHATスペース ---
    const targetChats = await db.chat.findMany({
      where: { space_id: spaceId, user_id: userId, delete_flag: 0 },
      select: { id: true, image_id: true },
    });
    const chatIds = targetChats.map((c) => c.id);
    for (const c of targetChats) {
      if (c.image_id !== null) candidateImageIds.add(c.image_id);
    }

    // 自分の投稿についたお気に入り + 自分がこのスペースで付けたお気に入り
    await db.favorite.updateMany({
      where: {
        delete_flag: 0,
        OR: [
          ...(chatIds.length > 0 ? [{ chat_id: { in: chatIds } }] : []),
          { space_id: spaceId, user_id: userId },
        ],
      },
      data: { delete_flag: 1 },
    });

    // 自分の既読ステータス
    await db.chatReadStatus.updateMany({
      where: { space_id: spaceId, user_id: userId, delete_flag: 0 },
      data: { delete_flag: 1 },
    });

    // 自分のチャット投稿
    if (chatIds.length > 0) {
      await db.chat.updateMany({
        where: { id: { in: chatIds }, delete_flag: 0 },
        data: { delete_flag: 1 },
      });
    }
  } else if (space.space_type === 2) {
    // --- TASKスペース ---
    const targetTasks = await db.task.findMany({
      where: { space_id: spaceId, user_id: userId, delete_flag: 0 },
      select: { id: true },
    });
    const taskIds = targetTasks.map((t) => t.id);

    // 自分のタスクに紐づくリマインド + このスペース内の自分のリマインド
    await db.reminder.updateMany({
      where: {
        delete_flag: 0,
        OR: [
          ...(taskIds.length > 0 ? [{ task_id: { in: taskIds } }] : []),
          { user_id: userId, task: { space_id: spaceId } },
        ],
      },
      data: { delete_flag: 1, status: 1 },
    });

    // 自分のタスク
    if (taskIds.length > 0) {
      await db.task.updateMany({
        where: { id: { in: taskIds }, delete_flag: 0 },
        data: { delete_flag: 1 },
      });
    }
  } else if (space.space_type === 3) {
    // --- QUESTIONスペース ---
    const spaceQuestions = await db.question.findMany({
      where: { space_id: spaceId, delete_flag: 0 },
      select: { id: true, user_id: true },
    });
    const allSpaceQuestionIds = spaceQuestions.map((q) => q.id);
    const myQuestionIds = spaceQuestions
      .filter((q) => q.user_id === userId)
      .map((q) => q.id);

    // 対象返信：①自分が作成した質問の全返信 ②同スペース内で自分が送った返信
    const targetQuestionChats =
      allSpaceQuestionIds.length > 0
        ? await db.questionChats.findMany({
            where: {
              delete_flag: 0,
              OR: [
                ...(myQuestionIds.length > 0
                  ? [{ question_id: { in: myQuestionIds } }]
                  : []),
                {
                  question_id: { in: allSpaceQuestionIds },
                  user_id: userId,
                },
              ],
            },
            select: { id: true, image_id: true },
          })
        : [];

    const targetQuestionChatIds = targetQuestionChats.map((qc) => qc.id);
    for (const qc of targetQuestionChats) {
      if (qc.image_id !== null) candidateImageIds.add(qc.image_id);
    }

    // 対象返信へのいいね + 自分がこのスペースで付けたいいね
    await db.nice.updateMany({
      where: {
        delete_flag: 0,
        OR: [
          ...(targetQuestionChatIds.length > 0
            ? [{ question_chat_id: { in: targetQuestionChatIds } }]
            : []),
          { space_id: spaceId, user_id: userId },
        ],
      },
      data: { delete_flag: 1 },
    });

    // 自分の質問の既読情報 + 自分のこのスペース内の既読情報
    await db.questionReadStatus.updateMany({
      where: {
        delete_flag: 0,
        OR: [
          ...(myQuestionIds.length > 0
            ? [{ question_id: { in: myQuestionIds } }]
            : []),
          { space_id: spaceId, user_id: userId },
        ],
      },
      data: { delete_flag: 1 },
    });

    if (targetQuestionChatIds.length > 0) {
      await db.questionChats.updateMany({
        where: { id: { in: targetQuestionChatIds }, delete_flag: 0 },
        data: { delete_flag: 1 },
      });
    }

    if (myQuestionIds.length > 0) {
      await db.question.updateMany({
        where: { id: { in: myQuestionIds }, delete_flag: 0 },
        data: { delete_flag: 1 },
      });
    }
  }

  // 5. 所属・招待・通知の論理削除
  await db.group.updateMany({
    where: { space_id: spaceId, user_id: userId, delete_flag: 0 },
    data: { delete_flag: 1 },
  });

  await db.invitation.updateMany({
    where: { space_id: spaceId, invitee_id: userId, delete_flag: 0 },
    data: { delete_flag: 1 },
  });

  await db.notification.updateMany({
    where: { space_id: spaceId, user_id: userId, delete_flag: 0 },
    data: { delete_flag: 1 },
  });

  // 6. 他から参照されていない画像の論理削除＋R2物理削除
  if (candidateImageIds.size > 0) {
    const ids = Array.from(candidateImageIds);

    const [usedByUsers, usedByChats, usedByQuestionChats] = await Promise.all([
      db.user.findMany({
        where: { profile_image_id: { in: ids }, delete_flag: 0 },
        select: { profile_image_id: true },
      }),
      db.chat.findMany({
        where: { image_id: { in: ids }, delete_flag: 0 },
        select: { image_id: true },
      }),
      db.questionChats.findMany({
        where: { image_id: { in: ids }, delete_flag: 0 },
        select: { image_id: true },
      }),
    ]);

    const stillUsed = new Set<number>();
    for (const u of usedByUsers) {
      if (u.profile_image_id !== null) stillUsed.add(u.profile_image_id);
    }
    for (const c of usedByChats) {
      if (c.image_id !== null) stillUsed.add(c.image_id);
    }
    for (const q of usedByQuestionChats) {
      if (q.image_id !== null) stillUsed.add(q.image_id);
    }

    const deletableImageIds = ids.filter((id) => !stillUsed.has(id));
    if (deletableImageIds.length > 0) {
      await deleteImages(deletableImageIds, db);
    }
  }

  return { ok: true };
}