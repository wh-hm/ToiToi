"use client";
import { useRouter } from "next/navigation";
import SpaceModal from "@/components/SpaceModal";
import { useState, useEffect, useRef } from "react";
import { signOut, useSession } from "next-auth/react";
import SpaceList from "@/components/SpaceList";
import { fetchWithTimeout } from "@/lib/api";
import { Loading } from "@/components/LoadingSpinner";
import { handleApiResponse } from "@/lib/api-utils";
import { ToiToiNotification } from "@/components/Toast";
import { DeleteConfirmModal } from "@/components/DeleteConfirmModal";
import { Space, SpacesState } from "@/types/space";
import { Goal } from "@/types/goal";
import { messageMaster } from "@/constants/greetings";
import { Celebration } from "@/components/Celebration";
import { MESSAGES } from "@/constants/messages";
import InviteModal from "@/components/InviteModal";

export default function Dashboard() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const [spaces, setSpaces] = useState<SpacesState>({
    chat: [],
    task: [],
    question: [],
  });

  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [selectedType, setSelectedType] = useState<number | null>(null);
  const [editingSpace, setEditingSpace] = useState<Space | null>(null);
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const [consecutiveLoginDays, setConsecutiveLoginDays] = useState<number>(0);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [showArchivedType1, setShowArchivedType1] = useState<number>(0);
  const [showArchivedType2, setShowArchivedType2] = useState<number>(0);
  const [showArchivedType3, setShowArchivedType3] = useState<number>(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const [isError, setIsError] = useState(false);
  const [isCelebrationShow, setIsCelebrationShow] = useState(false);
  const [celebrationOpacity, setCelebrationOpacity] = useState(false);
  const [celebrationMessage, setCelebrationMessage] = useState<string | null>(null);

  const triggerCelebration = (msg: string) => {
    setCelebrationMessage(msg);
    setIsCelebrationShow(true);
    setTimeout(() => setCelebrationOpacity(true), 50);

    setTimeout(() => {
      setCelebrationOpacity(false);
      setTimeout(() => setIsCelebrationShow(false), 500);
    }, 3000);
  };

  const [currentLoginMessage, setCurrentLoginMessage] = useState<{ name: string; text: string; image: string }>({
    name: "",
    text: "",
    image: ""
  });

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsCreateMenuOpen(false);
      }
    };

    if (isCreateMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isCreateMenuOpen]);

  // 連続ログインメッセージの更新
  const updateLoginMessage = (streakDays: number, isStreakAchieved: number) => {
    const now = new Date();
    const hour = now.getHours();
    let timeZone: "朝" | "昼" | "夜" = "昼";

    if (3 <= hour && hour < 11) {
      timeZone = "朝";
    } else if (11 <= hour && hour < 19) {
      timeZone = "昼";
    } else {
      timeZone = "夜";
    }

    const selectedZone = messageMaster[timeZone];
    // const finalMessageText = isStreakAchieved ? selectedZone.success : selectedZone.normal[Math.floor(Math.random() * 3)];
    const text = isStreakAchieved 
        ? selectedZone.success(streakDays) 
        : selectedZone.normal[Math.floor(Math.random() * selectedZone.normal.length)];
    setCurrentLoginMessage({
      name: selectedZone.charName,
      text: text,
      image: selectedZone.image
    });
  };

  // データのAPI取得処理
  const fetchSpaces = async () => {
    if (status === "unauthenticated") {
      ToiToiNotification.error(MESSAGES.E4003);
      router.push("/");
    }
    setIsError(false);

    setIsLoading(true);

    try {
      // ログイン状況の更新
      const loginRes = await fetchWithTimeout("/api/user/loginUpdate", { method: "PATCH" });
      if (loginRes.status === 404) {
        try {
          await signOut({ callbackUrl: '/' });
        } catch (e) {
          console.error(e);
        } 
      }
      if (!loginRes.ok) {
        await handleApiResponse(loginRes);
        throw new Error();
      }

      // ダッシュボードデータの取得
      const res = await fetchWithTimeout("/api/dashboard");
      if (res.status === 404) {
        try {
          await signOut({ callbackUrl: '/' });
        } catch (e) {
          console.error(e);
        } 
      }
      if (!res.ok) {
        await handleApiResponse(res);
        throw new Error();
      }
      const data = await res.json();
      console.log("ダッシュボードの最新データ：", data);
      // 1. 目標データのパース

      let streakDays = 0;
      let isStreakAchieved = false;

      if (data.current_streak !== undefined) {
        streakDays = Number(data.current_streak);
        isStreakAchieved = data.is_streak_achieved ?? (streakDays > 0);
      } else if (data.loginManagement) {
        const mgmt = Array.isArray(data.loginManagement) ? data.loginManagement[0] : data.loginManagement;
        if (mgmt) {
          streakDays = Number(mgmt.current_streak ?? mgmt.streak_days ?? mgmt.continuous_days ?? 0);
          isStreakAchieved = mgmt.is_streak_achieved ?? (streakDays > 0);
        }
      } else {
        streakDays = Number(data.streak_days ?? data.continuous_days ?? 0);
        isStreakAchieved = data.is_streak_achieved ?? (streakDays > 0);
      }
      setGoal(data.goal)
      setConsecutiveLoginDays(streakDays);
      updateLoginMessage(streakDays, isStreakAchieved ? 1 : 0);

      const targetData = data.spaces || data;

      const convertSpaces = (list: any[]): Space[] => {
        if (!Array.isArray(list)) return [];
        return list.map((s) => ({
          id: String(s.id),
          name: String(s.name),
          spaceType: Number(s.spaceType ?? s.space_type ?? 0),
          favoriteFlag: Number(s.favoriteFlag ?? s.favorite_flag ?? 0),
          isArchived: Number(s.isArchived ?? s.is_archived ?? 0),
          taskCount: Number(s.taskCount ?? s.task_count ?? 0),
          questionCount: Number(s.questionCount ?? s.question_count ?? 0),
          isOwner: Number(s.isOwner ?? 1),
        }));
      };
      setSpaces({
        chat: convertSpaces(targetData.chat),
        task: convertSpaces(targetData.task),
        question: convertSpaces(targetData.question),
      });
      setIsLoading(false);
      return targetData;
    } catch (error) {
      setIsError(true);
      console.error("取得失敗:", error);
    }finally{
      setIsLoading(false);
    }
  };
  //  モーダル開閉制御
  const openModal = (type: number) => {
    setSelectedType(type);
    setIsModalOpen(true);
  };

  const handleEdit = (space: Space) => {
    setEditingSpace(space);
    setSelectedType(space.spaceType);
    setIsModalOpen(true);
  };

  // 目標ステータスの更新
  const handleToggleGoalStatus = async () => {
    if (!goal) return;
    const previousStatus = goal.status;
    const newStatus = previousStatus === 1 ? 0 : 1;
    setGoal(prev => prev ? { ...prev, status: newStatus } : null);
    try {
      const res = await fetchWithTimeout("/api/goal/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus })
      });
      if (!res.ok) {
        await handleApiResponse(res);
        throw new Error("Failed to update status");
      }
      const data = await res.json();
      setGoal(data.updatedGoal);
      
      if(data.updatedGoal.status === 1){
        triggerCelebration("目標達成おめでとう！");
      }else{
        ToiToiNotification.info("目標を未達成に戻しました。");
      }
    } catch (error: any) {
      console.error(error);
      setGoal(prev => prev ? { ...prev, status: previousStatus } : null);
    }
  };

  const [modalConfig, setModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    description?: string;
    confirmText?: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    description: "",
    confirmText: "削除する",
    onConfirm: () => {},
  });

  const openDeleteConfirm = (id: string, spaceType: string) => {
    setModalConfig({
      isOpen: true,
      title: "スペースを削除する？",
      description: "削除すると、このスペースのデータは元に戻せなくなります。",
      confirmText: "削除する",
      onConfirm: async () => {
        const toastId = "delete-space-toast";
        try {
          // APIに送るパラメータ（もしAPI側が "TASK" などを求めているならそのまま使う）
          const res = await fetchWithTimeout(`/api/spaces/${id}?spaceType=${spaceType}`, {
            method: "DELETE"
          });
          if (!res.ok) {
            await handleApiResponse(res);
            throw new Error();
          }
          ToiToiNotification.success("スペースを削除しました！", toastId);
          setSpaces((prev) => {
            const key = spaceType.toLowerCase() as "chat" | "task" | "question";
            return {
              ...prev,
              [key]: prev[key].filter((s) => String(s.id) !== String(id)),
            };
          });
        } catch (error) {
          console.error(error);
        }
      },
    });
  };

  const openLeaveConfirm = (id: string, spaceType: number) => {
    setModalConfig({
      isOpen: true,
      title: "スペースから退会する？",
      description: "退会すると、このスペースにアクセスできなくなります。",
      confirmText: "退会する",
      onConfirm: async () => {
        const toastId = "leave-space-toast";
        try {
          const res = await fetchWithTimeout(`/api/spaces/${id}/leave`, {
            method: "DELETE",
          });
          if (!res.ok) {
            await handleApiResponse(res);
            throw new Error();
          }
          ToiToiNotification.success("スペースから退会しました！", toastId);
          window.dispatchEvent(new Event("refresh-header"));
          setSpaces((prev) => {
            const key = spaceType === 1 ? "chat" : spaceType === 2 ? "task" : "question";
            return {
              ...prev,
              [key]: prev[key].filter((s) => String(s.id) !== String(id)),
            };
          });
        } catch (error) {
          console.error(error);
        }
      },
    });
  };

  useEffect(() => {
    if (status === "unauthenticated") {
      ToiToiNotification.error(MESSAGES.E4003);
      router.push("/");
    }
  }, [status, router]);
  // ド時およびブラウザの「戻る」で復元された時にAPIを実行
  useEffect(() => {
    fetchSpaces();
    const handleUpdate = () => {
      fetchSpaces();
    };
    
    window.addEventListener("spacesUpdated", handleUpdate);

    // クリーンアップ関数
    return () => {
      window.removeEventListener("spacesUpdated", handleUpdate);
    };
  }, []);

  const showActiveGoal = !!(goal && goal.content && goal.content.trim() !== "");

  const getDisplaySpaces = (list: Space[], isShowArchived: number) => {
    const sorted = [...list].sort((a, b) => {
      if (a.isArchived !== b.isArchived) return a.isArchived - b.isArchived;
      if (a.favoriteFlag !== b.favoriteFlag) return b.favoriteFlag - a.favoriteFlag;
      return 0;
    });
    if (isShowArchived === 1) return sorted;
    return sorted.filter(s => s.isArchived === 0);
  };

    const displayType1 = getDisplaySpaces(spaces.chat, showArchivedType1);
    const displayType2 = getDisplaySpaces(
      spaces.task.map(s => ({ ...s, pendingCount: '未完了： ' + s.taskCount })), 
      showArchivedType2
    );
    const displayType3 = getDisplaySpaces(
    spaces.question.map(s => ({ ...s, pendingCount: '未解決： ' + s.questionCount })), 
    showArchivedType3
  );

  return (
    <>
      <Celebration 
        show={isCelebrationShow} 
        opacity={celebrationOpacity} 
        message={celebrationMessage} 
      />
      <section style={{ maxWidth: "900px", margin: "40px auto", padding: "30px", background: "white", borderRadius: "8px", boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}>
        <h1 style={{ fontSize: "28px", fontWeight: "bold", marginBottom: "20px" }}>ダッシュボード</h1>

        {isLoading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: "40px" }}>
            <Loading />
          </div>
        ) : (
          <>
            {currentLoginMessage.name && (
              <div style={{ marginBottom: "25px", display: "flex", alignItems: "center", gap: "16px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "16px 20px" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", flexShrink: 0, width: "70px" }}>
                  <img src={currentLoginMessage.image} alt={currentLoginMessage.name} style={{ width: "55px", height: "55px", borderRadius: "50%", objectFit: "cover", border: "2px solid #cbd5e1" }} />
                  <span style={{ fontSize: "12px", fontWeight: "bold", color: "#475569", textAlign: "center" }}>{currentLoginMessage.name}</span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", flexGrow: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", color: "#64748b" }}>
                    <span>連続ログイン:</span>
                    <span style={{ fontSize: "16px", fontWeight: "800", color: "#b45309" }}>{consecutiveLoginDays}</span>
                    <span>日目</span>
                  </div>
                  <div style={{ fontSize: "14px", color: "#1e293b", fontWeight: "500", lineHeight: "1.5" }}>{currentLoginMessage.text}</div>
                </div>
              </div>
            )}
            {/* 目構管理エリア */}
            <div style={{ marginBottom: "25px" }}>
              {showActiveGoal ? (
                <div style={{ padding: "20px", background: "#fef9c3", border: "1px solid #fef08a", borderRadius: "8px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "16px", flexGrow: 1 }}>
                    <span style={{ padding: "6px 12px", background: goal?.status === 1 ? "#16a34a" : "#dc2626", color: "white", borderRadius: "4px", fontSize: "13px", fontWeight: "bold" }}>
                      {goal?.status === 1 ? "達成" : "未達成"}
                    </span>
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                      <div style={{ fontSize: "12px", color: "#854d0e", fontWeight: "bold" }}>今週の目標</div>
                      <div style={{ fontSize: "18px", fontWeight: "bold", color: "#1e293b" }}>{goal?.content}</div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
                    <button type="button" onClick={handleToggleGoalStatus} style={{ padding: "8px 16px", background: goal?.status === 1 ? "#64748b" : "#16a34a", color: "white", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "bold", fontSize: "14px" }}>
                      {goal?.status === 1 ? "未達成に戻す" : "達成にする！"}
                    </button>
                    <button type="button" onClick={() => { setSelectedType(99); setEditingSpace({ id: goal?.id || "edit_goal", name: goal?.content || "", spaceType: 99, favoriteFlag: 0, isArchived: 0 }); setIsModalOpen(true); }} style={{ padding: "8px 16px", background: "#ca8a04", color: "white", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "bold", fontSize: "14px" }}>
                      編集
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ padding: "20px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "16px", color: "#166534", fontWeight: "bold" }}>今週の目標を登録しよう！</span>
                  <button 
                    type="button" 
                    onClick={() => { 
                      setSelectedType(99); 
                      setEditingSpace({ id: "new_goal", name: "", spaceType: 99, favoriteFlag: 0, isArchived: 0 }); 
                      setIsModalOpen(true); 
                    }} 
                    disabled={isError} // エラー時はボタンを無効化
                    style={{ 
                      padding: "8px 16px", 
                      background: isError ? "#94a3b8" : "#16a34a", // エラー時はグレーにする
                      color: "white", 
                      border: "none", 
                      borderRadius: "6px", 
                      cursor: isError ? "not-allowed" : "pointer", 
                      fontWeight: "bold", 
                      fontSize: "14px",
                      opacity: isError ? 0.6 : 1
                    }}
                  >
                    登録
                  </button>                
                </div>
              )}
            </div>
            {/* 各スペース一覧 */}
            <SpaceList
              title="チャット"
              items={displayType1}
              showArchived={showArchivedType1}
              onToggleArchive={(checked) => setShowArchivedType1(checked ? 1 : 0)}
              onEdit={handleEdit}
              onDelete={(id) => openDeleteConfirm(id, "CHAT")}
              onLeave={openLeaveConfirm}
            />
            <SpaceList
              title="タスク"
              items={displayType2}
              showArchived={showArchivedType2}
              onToggleArchive={(checked) => setShowArchivedType2(checked ? 1 : 0)}
              onEdit={handleEdit}
              onDelete={(id) => openDeleteConfirm(id, "TASK")}
              onLeave={openLeaveConfirm}
            />
            <SpaceList
              title="質問"
              items={displayType3}
              showArchived={showArchivedType3}
              onToggleArchive={(checked) => setShowArchivedType3(checked ? 1 : 0)}
              onEdit={handleEdit}
              onDelete={(id) => openDeleteConfirm(id, "QUESTION")}
              onLeave={openLeaveConfirm}
            />
            {/* 新規作成ボタンメニュー */}
            <div ref={menuRef} style={{ display: "flex", justifyContent: "flex-end", marginTop: "30px", position: "relative" }}>
              {/*招待ボタンメニュー*/}
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(true)}
                disabled={isError}
                style={{
                  padding: "12px 24px",
                  background: isError ? "#94a3b8" : "#16a34a", /* 緑色 */
                  color: "white",
                  border: "none",
                  borderRadius: "8px",
                  cursor: isError ? "not-allowed" : "pointer",
                  fontWeight: "bold",
                  fontSize: "14px",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  opacity: isError ? 0.6 : 1
                }}
              >
                <span className="w-4">＋</span> 招待
              </button>
              {isCreateMenuOpen && (
                <div style={{ position: "absolute", bottom: "50px", right: "0", background: "white", border: "1px solid #e2e8f0", borderRadius: "8px", boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)", padding: "8px 0", display: "flex", flexDirection: "column",  zIndex: 50 }}>
                  <button type="button" onClick={() => { setEditingSpace(null); openModal(1); setIsCreateMenuOpen(false); }} style={{ padding: "10px 16px", textAlign: "left", background: "none", border: "none", cursor: "pointer", fontSize: "14px", color: "#334155", fontWeight: "500" }} onMouseEnter={(e) => e.currentTarget.style.background = "#f1f5f9"} onMouseLeave={(e) => e.currentTarget.style.background = "none"}>チャットスペース</button>
                  <button type="button" onClick={() => { setEditingSpace(null); openModal(2); setIsCreateMenuOpen(false); }} style={{ padding: "10px 16px", textAlign: "left", background: "none", border: "none", cursor: "pointer", fontSize: "14px", color: "#334155", fontWeight: "500" }} onMouseEnter={(e) => e.currentTarget.style.background = "#f1f5f9"} onMouseLeave={(e) => e.currentTarget.style.background = "none"}>タスクスペース</button>
                  <button type="button" onClick={() => { setEditingSpace(null); openModal(3); setIsCreateMenuOpen(false); }} style={{ padding: "10px 16px", textAlign: "left", background: "none", border: "none", cursor: "pointer", fontSize: "14px", color: "#334155", fontWeight: "500" }} onMouseEnter={(e) => e.currentTarget.style.background = "#f1f5f9"} onMouseLeave={(e) => e.currentTarget.style.background = "none"}>質問スペース</button>
                </div>
              )}
              <button 
                type="button" 
                onClick={() => setIsCreateMenuOpen(prev => !prev)} 
                disabled={isError} 
                style={{ 
                  padding: "12px 24px", 
                  background: isError ? "#94a3b8" : "#2563eb", 
                  color: "white", 
                  border: "none", 
                  borderRadius: "8px", 
                  cursor: isError ? "not-allowed" : "pointer", 
                  fontWeight: "bold", 
                  fontSize: "14px", 
                  display: "flex", 
                  alignItems: "center", 
                  gap: "6px", 
                  width: "130px",
                  opacity: isError ? 0.6 : 1
                }}
              >
                <span className="w-4">{isCreateMenuOpen ? "×" : "＋"}</span> 新規作成
              </button>
            </div>
          </>
        )}

        <DeleteConfirmModal
          isOpen={modalConfig.isOpen}
          title={modalConfig.title}
          description={modalConfig.description}
          confirmText={modalConfig.confirmText}
          onClose={() => setModalConfig((prev) => ({ ...prev, isOpen: false }))}
          onConfirm={modalConfig.onConfirm}
        />

      </section>

      {/* モーダル管理 */}
      <SpaceModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingSpace(null);
        }}
        spaceType={selectedType ?? 1}
        editingSpace={editingSpace}
        onLeave={(space) => {
          setIsModalOpen(false);
          setEditingSpace(null);
          openLeaveConfirm(space.id, space.spaceType);
        }}
        onSave={async (name, selectedType, favoriteFlag, isArchived, inviteeId) => {
          const hasInvalidHtmlChars = /[<>"'$&]/.test(name);
          const hasScriptKeywords = /(javascript:|script|onload|onerror|alert\s*\(|confirm\s*\(|prompt\s*\()/i.test(name);

          if (hasInvalidHtmlChars || hasScriptKeywords) {
            ToiToiNotification.error("不適切な文字列（スクリプトや無効な記号）が含まれているため、登録できません。");
            return;
          }
          const isGoal = selectedType === 99;
          if (!name.trim()) {
            ToiToiNotification.error(isGoal ? "目標を入力してください。" : "スペース名を入力してください。");
            return;
          }
          if (isGoal) {
            const MAX_GOAL_LENGTH = 50;
            if (name.trim().length > MAX_GOAL_LENGTH) {
              ToiToiNotification.error(`目標は${MAX_GOAL_LENGTH}文字以内で入力してください。`);
              return;
            }
          } else {
            const MAX_SPACE_LENGTH = 20;
            if (name.trim().length > MAX_SPACE_LENGTH) {
              ToiToiNotification.error(`スペース名は${MAX_SPACE_LENGTH}文字以内で入力してください。`);
              return;
            }
          }
          const isEditingExistingSpace = editingSpace && editingSpace.id;
          const url = isGoal
            ? "/api/goal"
            : (isEditingExistingSpace ? `/api/spaces/${editingSpace.id}` : "/api/spaces");

          const bodyData = isGoal
            ? { content: name }
            : { name: name.trim(), favoriteFlag: favoriteFlag, isArchived: isArchived, spaceType: selectedType };

          const method = isEditingExistingSpace ? "PATCH" : "POST";
          console.log(bodyData);
          try {
            const res = await fetchWithTimeout(url, {
              method: method,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(bodyData),
            });
            if (!res.ok) {
              await handleApiResponse(res);
              throw new Error();
            }
            const data = await res.json();
            console.log(data);

            //招待API
            if (!isEditingExistingSpace && !isGoal && inviteeId) {
              try {
                const newSpaceId = data.space?.id;
                if (newSpaceId) {
                  const inviteRes = await fetch("/api/invitations", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      space_id: Number(newSpaceId),
                      invitee_id: inviteeId,
                    }),
                  });
                  if (!inviteRes.ok) {
                    const inviteData = await inviteRes.json();
                    ToiToiNotification.error(`スペースは作成しましたが、招待に失敗しました: ${inviteData.error}`);
                  } else {
                    ToiToiNotification.success("スペースの作成と招待が完了しました！");
                  }
                }
              } catch (e) {
                console.error("招待エラー:", e);
                ToiToiNotification.error("招待処理中にエラーが発生しました。");
              }
            } else {
              // 招待がない場合の通常の通知
              ToiToiNotification.success(isGoal ? "目標を保存しました！" : "スペースを保存しました！");
            }
            setIsModalOpen(false);
            setEditingSpace(null);
            window.dispatchEvent(new Event("refresh-header"));
            if (isGoal) {
              setGoal((prev)=>{
                return prev
                  ?{...prev, content: name }
                  :{id: "", status: 0,content: name};
              });
            } else {
              if (isEditingExistingSpace) {
                setSpaces((prev) => {
                    const updated = data.updatedSpace || {};
                    const actualSpaceType = Number(updated.space_type ?? editingSpace.spaceType ?? 1);
                    const key = actualSpaceType === 1 ? "chat" : actualSpaceType === 2 ? "task" : "question";
                    const list = [...prev[key]];
                    const index = list.findIndex(s => String(s.id) === String(editingSpace.id));
                    if (index !== -1) {
                        list[index] = {
                            ...list[index],
                            name: updated.name ?? list[index].name,
                            spaceType: updated.space_type ?? list[index].spaceType,
                            favoriteFlag: Number(updated.favorite_flag ?? updated.favoriteFlag ?? list[index].favoriteFlag ?? 0),
                            isArchived: Number(updated.is_archived ?? updated.isArchived ?? list[index].isArchived ?? 0),
                        };
                    }
                    list.sort((a, b) => {
                        if (a.isArchived !== b.isArchived) return a.isArchived - b.isArchived;
                        if (a.favoriteFlag !== b.favoriteFlag) return b.favoriteFlag - a.favoriteFlag;
                        return Number(a.id) - Number(b.id);
                    });
                    return {
                        ...prev,
                        [key]: list
                    };
                });
              } else {
                // 新規作成：該当する配列にデータを追加
                setSpaces((prev) => {
                  const newSpace = data.space || {};
                  const currentSpaceType = Number(newSpace.spaceType ?? newSpace.space_type ?? selectedType);
                  const key = currentSpaceType === 1 ? "chat" : currentSpaceType === 2 ? "task" : "question";
                  const formattedNewSpace = {
                    id: newSpace.id,
                    name: newSpace.name,
                    spaceType: currentSpaceType,
                    favoriteFlag: newSpace.favorite_flag,
                    isArchived: newSpace.is_archived,
                    taskCount: 0,
                    questionCount: 0,
                  };
                  return {
                    ...prev,
                    [key]: [...prev[key], formattedNewSpace]
                  };
                });
              }
            }
          } catch (error: any) {
            console.error(error);
          }
        }}
      />
      {isInviteModalOpen && (
        <InviteModal
          isOpen={isInviteModalOpen}
          onClose={() => setIsInviteModalOpen(false)}
          spaces={{ ...spaces, task: [] }}
          currentUserId={session?.user?.id || ""} 
        />
      )}
    </>
  );
}