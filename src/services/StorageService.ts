import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, DeleteObjectsCommand, ListObjectsV2Command} from "@aws-sdk/client-s3"; // 追加
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// S3クライアントの初期化（lib/s3.tsなどに切り出すとより綺麗です）
const s3Client = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

const BUCKET_NAME = process.env.R2_BUCKET_NAME!;

/**
 * 設計書の getImages メソッドの実装
 */
export async function getImages(imageIds: number[]): Promise<Map<number, string>> {
  if (!imageIds || imageIds.length === 0) return new Map();

  // 1. IDに基づいてDBから画像情報を取得
  const images = await prisma.image.findMany({
    where: { id: { in: imageIds }, delete_flag: 0 }
  });

  const urlMap = new Map<number, string>();
  
  // 2. 署名付きURLを生成して Map に格納
  await Promise.all(images.map(async (img) => {
    const command = new GetObjectCommand({ Bucket: BUCKET_NAME, Key: img.storage_key });
    const url = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
    
    // キーを number (ID) にする
    urlMap.set(img.id, url);
  }));

  return urlMap;
}

/**
 * メソッド名称：getImageCount
 * 概要：画像がアップロードされている数を取得
 */
export async function getImageCount(userId: string): Promise<number> {
  // チャットと質問チャットの image_id が存在する件数を合計
  const [chatCount, questionChatCount] = await Promise.all([
    prisma.chat.count({ where: { user_id: userId, delete_flag: 0, image_id: { not: null } } }),
    prisma.questionChats.count({ where: { user_id: userId, delete_flag: 0, image_id: { not: null } } })
  ]);
  return chatCount + questionChatCount;
}


/**
 * 画像を1つ物理削除する
 */
export async function deleteImage(imageKey: string): Promise<boolean> {
  if (!imageKey?.trim()) return false;

  try {
    await s3Client.send(new DeleteObjectCommand({ Bucket: BUCKET_NAME, Key: imageKey }));
    return true;
  } catch (error) {
    console.error("deleteImage: 削除失敗", error);
    return false;
  }
}

export async function deleteImages(
  imageIds: number[],
  tx?: Prisma.TransactionClient
): Promise<boolean> {
  if (!imageIds || imageIds.length === 0) return true;

  const db = tx ?? prisma;

  // 1. DBから未削除の対象 storage_key を取得
  const images = await db.image.findMany({
    where: { id: { in: imageIds }, delete_flag: 0 },
    select: { id: true, storage_key: true },
  });

  if (images.length === 0) return true;

  // 2. 先にDB側を論理削除（tx内なら後続のR2失敗時にロールバックされる）
  await db.image.updateMany({
    where: { id: { in: images.map((i) => i.id) } },
    data: { delete_flag: 1 },
  });

  // 3. オブジェクトストレージから物理削除（S3/R2の上限1000件ごとに分割）
  for (let i = 0; i < images.length; i += 1000) {
    const chunk = images.slice(i, i + 1000);
    await s3Client.send(
      new DeleteObjectsCommand({
        Bucket: BUCKET_NAME,
        Delete: {
          Objects: chunk.map((img) => ({ Key: img.storage_key })),
        },
      })
    );
  }

  return true;
}

/**
 * 画像をR2にアップロードして、ファイル名を返す関数
 */
// StorageService.ts の修正
export async function uploadProfileImage(image: File, userId: string): Promise<number> {
  const fileName = `profile_${userId}_${Date.now()}.png`;

  await s3Client.send(new PutObjectCommand({
    Bucket: BUCKET_NAME,
    Key: fileName,
    Body: Buffer.from(await image.arrayBuffer()),
    ContentType: image.type,
  }));

  const created = await prisma.image.create({
    data: {
      storage_key: fileName,
      size_bytes: image.size,
      mime_type: image.type,
    },
  });

  return created.id;
}

// チャット用（既存の uploadImages を復元）
export async function uploadImages(images: File[], userId: string, spaceId: number): Promise<string[]> {
  let currentCount = await getImageCount(userId);

  const uploadTasks = images.map(async (image, index) => {
    const fileName = `${userId}_${spaceId}_${(currentCount + index + 1).toString().padStart(3, '0')}.png`;

    await s3Client.send(new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: fileName,
      Body: Buffer.from(await image.arrayBuffer()),
      ContentType: image.type,
    }));

    await prisma.image.create({
      data: { storage_key: fileName, size_bytes: image.size, mime_type: image.type }
    });

    return fileName;
  });

  return await Promise.all(uploadTasks);
}

export async function getAuthorizedImageIds(userId: string): Promise<number[]> {
  const images = await prisma.image.findMany({
    where: {
      delete_flag: 0, // ← ここに Image 自体の削除フラグ条件を追加
      OR: [
        {
          chats: {
            some: {
              space: { user_id: userId, delete_flag: 0 }
            }
          }
        },
        {
          questionChats: {
            some: {
              question: {
                space: { user_id: userId, delete_flag: 0 }
              }
            }
          }
        }
      ]
    },
    select: { id: true }
  });

  return images.map(img => img.id);
}