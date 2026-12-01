import { prisma } from "@/lib/prisma";
import { deleteImage, getImages } from "./StorageService";
import { Prisma } from "@prisma/client";

type Tx = Omit<
  Prisma.TransactionClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;

export async function checkQuestionChat(
  chatId: number,
  questionId: number,
  userId?: string
): Promise<boolean> {
  const whereClause: any = {
    id: chatId,
    question_id: questionId,
  };

  if (userId) {
    whereClause.user_id = userId;
  }

  const chat = await prisma.questionChats.findFirst({
    where: whereClause,
  });

  if (!chat || chat.delete_flag === 1) return false;
  return true;
}

export async function getQuestionChatsWithImages(userId: string, questionId: number) {
  const qChats = await prisma.questionChats.findMany({
    where: {
      delete_flag: 0,
      question_id: questionId,
    },
    orderBy: { created_at: "asc" },
    include: { image: true },
  });

  const imageIds = qChats
    .map((c) => c.image_id)
    .filter((id): id is number => id !== null);

  const userIds = Array.from(
    new Set(
      qChats
        .map((c) => c.user_id)
        .filter((id): id is string => typeof id === "string" && id !== "")
    )
  );

  const users =
    userIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: {
            id: true,
            username: true,
            profile_image_id: true,
          },
        })
      : [];

  const profileImageIds = users
    .map((u) => u.profile_image_id)
    .filter((id): id is number => id !== null);

  const allImageIds = Array.from(new Set([...imageIds, ...profileImageIds]));
  const urlMap =
    allImageIds.length > 0 ? await getImages(allImageIds) : new Map<number, string>();

  const userMap = new Map(
    users.map((u) => [
      u.id,
      {
        ...u,
        profile_image_url: u.profile_image_id
          ? urlMap.get(u.profile_image_id) || null
          : null,
      },
    ])
  );

  return qChats.map((qChat) => ({
    ...qChat,
    signedImageUrl: qChat.image_id ? urlMap.get(qChat.image_id) || null : null,
    user: qChat.user_id ? userMap.get(qChat.user_id) || null : null,
  }));
}

export async function registerQuestionChat(
  data: {
    questionId: number;
    userId: string;
    message?: string;
    imageUrl?: string;
    caption?: string;
    stamp?: string;
  },
  tx?: any
) {
  const prismaClient = tx || prisma;

  let imageId: number | undefined;

  if (data.imageUrl) {
    const img = await prismaClient.image.findFirst({
      where: { storage_key: data.imageUrl },
    });

    if (img && data.caption) {
      await prismaClient.image.update({
        where: { id: img.id },
        data: { caption: data.caption },
      });
    }
    imageId = img?.id;
  }

  const createdChat = await prismaClient.questionChats.create({
    data: {
      question_id: data.questionId,
      user_id: data.userId,
      message: data.message,
      stamp: data.stamp,
      image_id: imageId,
    },
    include: { image: true },
  });

  const sender = await prismaClient.user.findUnique({
    where: { id: data.userId },
    select: {
      id: true,
      username: true,
      profile_image_id: true,
    },
  });

  let profileImageUrl: string | null = null;
  if (sender?.profile_image_id) {
    const profileUrlMap = await getImages([sender.profile_image_id]);
    profileImageUrl = profileUrlMap.get(sender.profile_image_id) || null;
  }

  return {
    ...createdChat,
    user: sender ? { ...sender, profile_image_url: profileImageUrl } : null,
  };
}

export async function updateQuestionChat(
  chatId: number,
  questionId: number,
  userId: string,
  message: string
) {
  const result = await prisma.questionChats.update({
    where: {
      id: chatId,
      question_id: questionId,
      user_id: userId,
      delete_flag: 0,
    },
    data: { message: message, updated_at: new Date() },
  });
  return result;
}

export async function deleteQuestionChat(
  chatId: number,
  questionId: number,
  userId: string
): Promise<boolean> {
  const chat = await prisma.questionChats.findFirst({
    where: { id: chatId, question_id: questionId, user_id: userId, delete_flag: 0 },
    include: { image: true },
  });

  if (!chat) return false;

  await prisma.questionChats.update({
    where: {
      id: chatId,
      question_id: questionId,
      user_id: userId,
      delete_flag: 0,
    },
    data: { delete_flag: 1 },
  });

  if (chat.image) {
    try {
      await deleteImage(chat.image.storage_key);
      await prisma.image.update({
        where: { id: chat.image_id! },
        data: { delete_flag: 1 },
      });
    } catch (e) {
      console.error("画像削除失敗:", e);
    }
  }
  return true;
}

export async function toggleLike(
  chatId: number,
  questionId: number,
  userId: string
) {
  const chat = await prisma.questionChats.findFirst({
    where: { id: chatId, question_id: questionId, delete_flag: 0 },
  });
  if (!chat) throw new Error("対象が見つかりません。");

  if (chat.user_id === userId) {
    throw new Error("FORBIDDEN_SELF_LIKE");
  }

  return await prisma.questionChats.update({
    where: { id: chatId },
    data: { nice_flag: chat.nice_flag === 0 ? 1 : 0 },
  });
}

export async function deleteQuestionChats(
  ids: number[],
  questionId: number,
  userId: string,
  tx?: Tx
): Promise<boolean> {
  if (!ids.length) return false;
  const db = tx || prisma;

  try {
    const chats = await db.questionChats.findMany({
      where: { id: { in: ids }, question_id: questionId, user_id: userId },
      select: { image_id: true, image: { select: { storage_key: true } } },
    });

    const result = await db.questionChats.updateMany({
      where: {
        id: { in: ids },
        question_id: questionId,
        user_id: userId,
        delete_flag: 0,
      },
      data: { delete_flag: 1 },
    });

    if (result.count > 0) {
      const imageIds = chats
        .map((c) => c.image_id)
        .filter((id): id is number => !!id);
      const storageKeys = chats
        .map((c) => c.image?.storage_key)
        .filter((key): key is string => !!key);

      await Promise.all(storageKeys.map((key) => deleteImage(key)));
      await db.image.updateMany({
        where: { id: { in: imageIds } },
        data: { delete_flag: 1 },
      });
    }
    return result.count > 0;
  } catch (e) {
    console.error("一括削除失敗:", e);
    return false;
  }
}