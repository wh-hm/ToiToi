import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth-guard";
import { leaveGroup } from "@/services/GroupService";
import { MESSAGES } from "@/constants/messages";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext();
  if ("error" in auth) {
    return NextResponse.json(
      { message: auth.error, code: auth.code },
      { status: auth.status }
    );
  }

  try {
    const { id } = await params;
    const spaceId = Number(id);

    if (!Number.isInteger(spaceId) || spaceId <= 0) {
      return NextResponse.json(
        { message: MESSAGES.E1001("スペースID") },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(
      (tx) => leaveGroup(spaceId, auth.user_id, tx),
      { timeout: 15000 }
    );

    if (!result.ok) {
      switch (result.reason) {
        case "SPACE_NOT_FOUND":
          return NextResponse.json(
            { message: MESSAGES.E1010("スペース") },
            { status: 409 }
          );
        case "OWNER_CANNOT_LEAVE":
          return NextResponse.json(
            { message: "スペースの作成者は退会できません。スペースの削除を行ってください。" },
            { status: 403 }
          );
        case "NOT_A_MEMBER":
          return NextResponse.json(
            { message: "このスペースに所属していません。" },
            { status: 404 }
          );
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: "スペースから退会しました。",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE Leave Space Error:", error);
    return NextResponse.json(
      { message: "スペースからの退会に失敗しました。" },
      { status: 500 }
    );
  }
}