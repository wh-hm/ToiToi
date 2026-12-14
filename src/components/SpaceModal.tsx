"use client";

import { useState, useEffect } from "react";

type SpaceModalProps = {
  isOpen: boolean;
  onClose: () => void;
  spaceType: number;
  editingSpace: {
    id: string;
    name: string;
    spaceType: number;
    favoriteFlag: number;
    isArchived: number;
    isOwner?: number;
  } | null;
  onSave: (name: string, selectedType: number, favoriteFlag: number, isArchived: number, inviteeId?: string) => Promise<void>;
  onLeave?: (space: { id: string; name: string; spaceType: number }) => void;
};

export default function SpaceModal({ isOpen, onClose, spaceType, editingSpace, onSave, onLeave }: SpaceModalProps) {
  const [name, setName] = useState("");
  const [selectedType, setSelectedType] = useState(spaceType);
  const [favoriteFlag, setFavoriteFlag] = useState(0);
  const [isArchived, setIsArchived] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 👇 変更点: 招待ID用のStateを追加
  const [inviteeId, setInviteeId] = useState("");
  const memberOnlyFlag = editingSpace?.id && spaceType !== 99 && editingSpace.isOwner === 0 ? 1 : 0;

  useEffect(() => {
    if (isOpen) {
      setName(editingSpace ? editingSpace.name : "");
      setSelectedType(editingSpace ? editingSpace.spaceType : spaceType);
      setFavoriteFlag(editingSpace ? editingSpace.favoriteFlag : 0);
      setIsArchived(editingSpace ? editingSpace.isArchived ?? 0 : 0);
      setInviteeId(""); // モーダルを開くたびに招待IDをリセット
    }
  }, [isOpen, editingSpace, spaceType]);

  const handleSave = async () => {
    setIsSubmitting(true);
    try {
      // 👇 変更点: onSave に inviteeId を渡す
      await onSave(name, selectedType, favoriteFlag, isArchived, inviteeId);
    } catch (error) {
      console.error("保存失敗:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        display: isOpen ? "flex" : "none",
        position: "fixed",
        top: 0, left: 0, width: "100%", height: "100%",
        backgroundColor: "rgba(15, 23, 42, 0.3)",
        backdropFilter: "blur(6px)",
        justifyContent: "center", alignItems: "center",
        zIndex: 1000
      }}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: "#ffffff",
          padding: "24px 28px",
          borderRadius: "14px",
          width: "100%",
          maxWidth: "460px",
          boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.08), 0 10px 10px -5px rgba(0, 0, 0, 0.03)"
        }}>

        {/* 【1. ヘッダー】 */}
        <div style={{ marginBottom: "20px" }}>
          <h3 style={{ margin: 0, fontSize: "19px", fontWeight: "700", color: "#0f172a", letterSpacing: "-0.025em" }}>
            {spaceType === 99
              ? "目標の管理"
              : memberOnlyFlag === 1
                ? "スペースの詳細"
                : editingSpace?.id
                  ? "スペースの編集"
                  : spaceType === 1
                    ? "チャットスペース作成"
                    : spaceType === 2
                      ? "タスクスペース作成"
                      : spaceType === 3
                        ? "質問スペース作成"
                        : "新規スペース作成"}
          </h3>
        </div>

        {/* 【2. 入力欄】 */}
        <div style={{ marginBottom: !editingSpace?.id && (spaceType === 1 || spaceType === 3) ? "16px" : "24px", position: "relative", display: "flex", alignItems: "center" }}>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={memberOnlyFlag === 1}
            placeholder="名前を入力"
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: memberOnlyFlag === 1 ? "12px 14px" : "12px 44px 12px 14px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "15px",
              color: memberOnlyFlag === 1 ? "#64748b" : "#334155",
              outline: "none",
              background: memberOnlyFlag === 1 ? "#f1f5f9" : "#f8fafc",
              transition: "border-color 0.2s",
            }}
          />

          {spaceType !== 99 && memberOnlyFlag === 0 && (
            <button
              type="button"
              onClick={() => setFavoriteFlag(favoriteFlag === 0 ? 1 : 0)}
              style={{
                position: "absolute",
                right: "12px",
                background: "none",
                border: "none",
                cursor: "pointer",
                fontSize: "20px",
                color: favoriteFlag === 1 ? "#eab308" : "#94a3b8",
                padding: "4px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
              title="お気に入り"
            >
              {favoriteFlag === 1 ? "★" : "☆"}
            </button>
          )}
        </div>

        {/* 👇 変更点: チャット(1)または質問(3)の「新規作成時」のみ表示する招待入力欄 */}
        {!editingSpace?.id && (spaceType === 1 || spaceType === 3) && (
          <div style={{ marginBottom: "24px" }}>
            <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#475569", marginBottom: "6px" }}>
              一緒に参加するユーザーを招待（任意）
            </label>
            <input
              type="text"
              value={inviteeId}
              onChange={(e) => setInviteeId(e.target.value)}
              placeholder="招待するユーザーのID（空欄でも可）"
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                fontSize: "14px",
                color: "#334155",
                outline: "none",
                background: "#ffffff",
                transition: "border-color 0.2s",
              }}
            />
          </div>
        )}

        {/* 【3. アクションエリア】 */}
        <div style={{
          display: "flex",
          justifyContent: "flex-end",
          alignItems: "center",
          borderTop: "1px solid #f1f5f9",
          paddingTop: "16px",
          gap: "8px"
        }}>
          {/* オーナー時：アーカイブボタン */}
          {spaceType !== 99 && memberOnlyFlag === 0 && (
            <button
              type="button"
              onClick={() => setIsArchived(isArchived === 0 ? 1 : 0)}
              style={{
                marginRight: "auto",
                padding: "0 20px",
                height: "38px",
                borderRadius: "6px",
                cursor: "pointer",
                fontWeight: "bold",
                fontSize: "13px",
                transition: "all 0.2s ease",
                background: isArchived === 1 ? "#e2e8f0" : "#ffffff",
                color: isArchived === 1 ? "#334155" : "#475569",
                border: isArchived === 1 ? "1px solid #cbd5e1" : "1px solid #e4e4e7"
              }}
            >
              {isArchived === 1 ? "アーカイブ済" : "アーカイブ"}
            </button>
          )}

          {/* 参加メンバー時：退会ボタン */}
          {memberOnlyFlag === 1 && editingSpace && onLeave && (
            <button
              type="button"
              onClick={() =>
                onLeave({
                  id: editingSpace.id,
                  name: editingSpace.name,
                  spaceType: editingSpace.spaceType,
                })
              }
              style={{
                marginRight: "auto",
                padding: "0 18px",
                height: "38px",
                borderRadius: "6px",
                cursor: "pointer",
                fontWeight: "bold",
                fontSize: "13px",
                transition: "all 0.2s ease",
                background: "#fef2f2",
                color: "#dc2626",
                border: "1px solid #fecaca",
              }}
            >
              スペースを退会
            </button>
          )}

          {/* 保存する（オーナーまたは新規作成時のみ表示） */}
          {memberOnlyFlag === 0 && (
            <button
              type="button"
              onClick={handleSave}
              disabled={isSubmitting}
              style={{
                padding: "0 18px",
                height: "38px",
                background: isSubmitting ? "#9ca3af" : "#2563eb",
                color: "white",
                border: "none",
                borderRadius: "6px",
                cursor: isSubmitting ? "not-allowed" : "pointer",
                opacity: isSubmitting ? 0.7 : 1,
                fontWeight: "600",
                fontSize: "14px",
                boxShadow: "0 1px 2px rgba(37, 99, 235, 0.2)"
              }}
            >
              {isSubmitting ? "保存中..." : "保存する"}
            </button>
          )}

          {/* キャンセル / 閉じる */}
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "0 16px",
              height: "38px",
              background: "#ffffff",
              color: "#64748b",
              border: "1px solid #e2e8f0",
              borderRadius: "6px",
              cursor: "pointer",
              fontWeight: "600",
              fontSize: "14px"
            }}
          >
            {memberOnlyFlag === 1 ? "閉じる" : "キャンセル"}
          </button>
        </div>
      </div>
    </div>
  );
}