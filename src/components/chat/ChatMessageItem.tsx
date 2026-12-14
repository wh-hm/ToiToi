import { useState, useRef } from "react";
import { Popover, PopoverContent, PopoverTrigger, Avatar } from "@nextui-org/react";
import { Star, ThumbsUp, User } from "lucide-react";
import { CHAT_COLOR_PALETTE, ChatMessageItemProps } from "@/types/chat";
import { formatDateTime } from "@/lib/formData";

export default function ChatMessageItem({
  message, spaceId, isOpen, isSubmitting,
  onOpenChange, onToggleFavorite, onEdit, onDelete, onBackgroundChange, setEditValue, onNiceFlag, onImageClick, onScrollBottom, type, currentUserId, searchQuery
}: ChatMessageItemProps) {

  const [isHovered, setIsHovered] = useState(false);
  const [placement, setPlacement] = useState<"top-end" | "bottom-end">("bottom-end");
  const [isStampError, setIsStampError] = useState(false);
  const [errorIndices, setErrorIndices] = useState<number[]>([]);

  const targetRef = useRef<HTMLDivElement>(null);
  const offsetValue = placement === "bottom-end" ? 100 : 10;
  const isOnlyStamp = message.stamp && !message.message;
  const backgroundColor = CHAT_COLOR_PALETTE[message.background as keyof typeof CHAT_COLOR_PALETTE] || "white";

  const handleContextMenu = (e: React.MouseEvent) => {
    if (isSubmitting) return;

    e.preventDefault();
    if (window.getSelection()?.toString()) return;
    if (e.ctrlKey || e.metaKey) return;

    if (targetRef.current) {
      const rect = targetRef.current.getBoundingClientRect();
      const shouldOpenUp = rect.top > window.innerHeight / 2;
      setPlacement(shouldOpenUp ? "top-end" : "bottom-end");
    }
    onOpenChange(true);
  };

  const hasImage = !!(message.signedImageUrl || (message as any).previewImages || message.imageUrl);
  const senderId = message.user_id || (message as any).userId;
  const isMine = (message as any).isMine !== undefined
    ? (message as any).isMine
    : String(senderId) === String(currentUserId);

  // 検索ワードをハイライト表示するヘルパー
  const renderHighlightedMessage = (text: string) => {
    const query = searchQuery?.trim();
    if (!query) return text;

    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const parts = text.split(new RegExp(`(${escaped})`, "gi"));
    return parts.map((part, idx) =>
      part.toLowerCase() === query.toLowerCase() ? (
        <mark key={idx} className="bg-yellow-200 text-gray-900 rounded px-0.5">
          {part}
        </mark>
      ) : (
        part
      )
    );
  };

  return (
    <div className={`relative flex flex-col w-full ${isMine ? "items-end" : "items-start"}`}>
      <Popover
        placement={placement}
        offset={offsetValue}
        isOpen={isOpen && !isSubmitting}
        onOpenChange={onOpenChange}
        triggerRef={targetRef as React.RefObject<HTMLElement>}
        shouldCloseOnInteractOutside={() => true}
        isKeyboardDismissDisabled={true}
      >
        <PopoverTrigger>
          <div className="w-0 h-0" />
        </PopoverTrigger>

        <PopoverContent className="w-[200px] p-2 data-[placement=bottom-end]:mt-2 data-[placement=top-end]:mb-2">
          <div className="flex flex-col w-full">
            {isMine && (
              <>
                {!isOnlyStamp && !hasImage && message.message && (
                  <button
                    disabled={isSubmitting}
                    onClick={() => {
                      onOpenChange(false);
                      setEditValue(message.message || "");
                      onEdit(message.id);
                    }}
                    className="w-full text-left p-3 text-sm text-gray-700 hover:bg-gray-100 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
                  >編集</button>
                )}
                <button
                  disabled={isSubmitting}
                  onClick={() => { onOpenChange(false); onDelete(message.id, spaceId); }}
                  className="w-full text-left p-3 text-sm text-red-500 hover:bg-gray-100 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
                >削除</button>
              </>
            )}
            {type === "chat" && (
              <button
                disabled={isSubmitting}
                onClick={() => { onOpenChange(false); onToggleFavorite?.(message.id, message.favorite_flag === 1 ? 0 : 1); }}
                className="w-full text-left p-3 text-sm text-gray-700 hover:bg-gray-100 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
              >{message.favorite_flag === 1 ? "お気に入り解除" : "お気に入り登録"}</button>
            )}
            {type === "question" && !isMine &&(
              <button
                disabled={isSubmitting}
                onClick={() => { onOpenChange(false); onNiceFlag?.(message.id, message.niceFlag === 1 ? 0 : 1); }}
                className="w-full text-left p-3 text-sm text-gray-700 hover:bg-gray-100 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
              >{message.niceFlag === 1 ? "いいね解除" : "いいね登録"}</button>
            )}
          </div>

          {!isOnlyStamp && type === "chat" && isMine && (
            <>
              <div className="w-full h-px bg-gray-100 my-1" />
              <div className="flex flex-col w-full p-2 gap-2">
                <p className="text-[9px] text-gray-400 uppercase font-bold tracking-wider">背景色を選択</p>
                <div className="flex gap-2 overflow-x-auto scrollbar-hide py-2 px-1" style={{ scrollbarWidth: 'none' }}>
                  {Object.entries(CHAT_COLOR_PALETTE).map(([index, color]) => (
                    <button
                      key={index}
                      disabled={isSubmitting}
                      className={`w-7 h-7 flex-shrink-0 rounded-full border disabled:opacity-50 disabled:cursor-not-allowed ${message.background === Number(index) ? "ring-2 ring-blue-400" : ""}`}
                      style={{ backgroundColor: color }}
                      onClick={() => { onOpenChange(false); onBackgroundChange?.(message.id, Number(index)); }}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </PopoverContent>
      </Popover>

      <div className={`flex items-start w-full gap-2 ${isMine ? "justify-end" : "justify-start"}`}>
        {/* 相手のプロフィール画像 */}
        {!isMine && (
          <Avatar
            src={message.user?.profile_image_url || undefined}
            name={message.user?.username || "?"}
            fallback={<User className="w-4 h-4 text-gray-500" />}
            size="sm"
            className="flex-shrink-0 mt-1"
          />
        )}

        <div className={`flex flex-col max-w-[80%] ${isMine ? "items-end" : "items-start"}`}>
          {/* 相手のユーザー名 */}
          {!isMine && (
            <span className="text-xs text-gray-500 mb-1 ml-1 font-medium">
              {message.user?.username || "ユーザー"}
            </span>
          )}

          <div className={`flex items-center ${isMine ? "justify-end" : "justify-start"}`}>
            {isMine && (
              <div className="w-4 h-4 flex-shrink-0 mr-3">
                {type === "chat" ? (
                  message.favorite_flag === 1 && <Star className="text-yellow-400 fill-yellow-400" />
                ) : (
                  message.niceFlag === 1 && <ThumbsUp className="text-yellow-400 fill-yellow-400" />
                )}
              </div>
            )}

            <div
              ref={targetRef}
              onMouseEnter={() => !isOpen && !isSubmitting && setIsHovered(true)}
              onMouseLeave={() => setIsHovered(false)}
              onContextMenu={handleContextMenu}
              style={{
                backgroundColor: isOnlyStamp ? "transparent" : backgroundColor,
                transition: "all 0.2s ease"
              }}
              className={`
                w-fit cursor-context-menu transition-transform duration-200 
                ${isOnlyStamp ? "p-0 pr-2" : "p-3 rounded-2xl border border-gray-200 shadow-sm"}
                ${(isHovered || isOpen) && !isSubmitting ? "brightness-90" : "brightness-100"}
              `}
            >
              {message.image?.delete_flag === 1 && (
                <div className="w-32 h-32 flex flex-col items-center justify-center bg-gray-100 border-2 border-dashed border-gray-300 rounded-lg p-2 text-center">
                  <span className="text-gray-700 font-bold text-[11px] leading-tight select-none">
                    画像が<br />見つかりません
                  </span>
                </div>
              )}

              {message.message && (
                <p className="text-lg text-gray-800 whitespace-pre-wrap select-none">
                  {renderHighlightedMessage(message.message)}
                </p>
              )}

              {message.stamp ? (
                !isStampError ? (
                  <img
                    src={`/stamps/${message.stamp}.png`}
                    className="w-32 h-32 object-contain aspect-square"
                    onError={() => setIsStampError(true)}
                  />
                ) : (
                  <div className="w-32 h-32 flex flex-col items-center justify-center bg-gray-100 border-2 border-dashed border-gray-300 rounded-lg p-2 text-center">
                    <span className="text-gray-700 font-bold text-[11px] leading-tight select-none">
                      スタンプが<br />見つかりません
                    </span>
                  </div>
                )
              ) : null}

              {((message as any).previewImages || [message.signedImageUrl]).filter(Boolean).map((url: string, index: number) => {
                const isError = errorIndices.includes(index);
                const realStorageKey = (message as any).storageKey || url;
                return !isError ? (
                  <img
                    key={`img-item-${index}`}
                    src={url}
                    alt="chat image"
                    className="max-w-[200px] h-auto rounded-lg border border-gray-200"
                    onLoad={() => onScrollBottom?.(true)}
                    onClick={() => onImageClick?.(realStorageKey)}
                    onError={() => {
                      if (!url.startsWith("blob:")) {
                        setErrorIndices(prev => [...prev, index]);
                      }
                    }}
                  />
                ) : (
                  <div
                    key={`img-error-${message.id}-${index}`}
                    className="w-32 h-32 flex flex-col items-center justify-center bg-gray-100 border-2 border-dashed border-gray-300 rounded-lg p-2 text-center"
                  >
                    <span className="text-gray-700 font-bold text-[11px] leading-tight select-none">
                      画像が<br />見つかりません
                    </span>
                  </div>
                );
              })}
            </div>

            {!isMine && (
              <div className="w-4 h-4 flex-shrink-0 ml-3">
                {type === "chat" ? (
                  message.favorite_flag === 1 && <Star className="text-yellow-400 fill-yellow-400" />
                ) : (
                  message.niceFlag === 1 && <ThumbsUp className="text-yellow-400 fill-yellow-400" />
                )}
              </div>
            )}
          </div>

          <div className={`flex items-end gap-1 mt-1 ${isMine ? "flex-row-reverse" : "flex-row"}`}>
            <span className="text-[10px] text-gray-400">
              {formatDateTime(message.created_at, message.updated_at)}
            </span>
            {isMine && (message.is_read ?? 0) === 1 && (
              <span className="text-[10px] text-gray-500 mb-[1px]">既読</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}