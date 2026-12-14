import { NextResponse } from "next/server";
import { registerUser } from "@/services/UserService";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { MESSAGES } from "@/constants/messages";

export async function POST() {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.id) {
            return NextResponse.json({ message: MESSAGES.E4001 }, { status: 401 });
        }
        const googleId = session.user.id;
        const email = session.user.email;

        if (!email) {
            return NextResponse.json({ message: MESSAGES.E4001 }, { status: 400 });
        }

        const user = await registerUser(googleId, email);

        return NextResponse.json({ 
            hasUsername: user.username,
            message: MESSAGES.USER001, 
        }, { status: 200 });
        
    } catch (error) {
        console.error("ログインAPIエラー:", error);
        console.log("ログインAPIエラー:", error);
        return NextResponse.json({ message: MESSAGES.E4003}, { status: 500 });
    }
}