"use client";

import { useState } from "react";
import { STANDARD_DIETARY_TAGS, type StandardDietaryTag } from "../dietary-tags";

type PreviewItem = {
  id: string;
  name: string;
  category: string;
  currentTags: string[];
  suggestedTags: StandardDietaryTag[];
  changed: boolean;
};

type PreviewResponse = {
  mode: "ai" | "local-fallback";
  model: string;
  warning?: string;
  total: number;
  offset?: number;
  limit?: number;
  nextOffset?: number | null;
  hasMore?: boolean;
  changedCount: number;
  items: PreviewItem[];
  error?: string;
};

const SPICE_TAGS = new Set<StandardDietaryTag>(["不辣", "微辣", "香辣"]);
const PREVIEW_BATCH_SIZE = 10;

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`服务器响应超时或返回异常（HTTP ${response.status}），请稍后重试`);
  }
}

export function DietaryTagNormalizer({
  onApplied,
  onNotice,
}: {
  onApplied: () => void;
  onNotice: (message: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [applying, setApplying] = useState(false);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [items, setItems] = useState<PreviewItem[]>([]);
  const [onlyChanged, setOnlyChanged] = useState(true);

  const runPreview = async () => {
    setLoading(true);
    setProgress({ done: 0, total: 0 });
    try {
      const collected: PreviewItem[] = [];
      let offset = 0;
      let total = 0;
      let usedAi = false;
      let usedFallback = false;
      let resolvedModel = "local-rules";
      let firstWarning = "";

      while (true) {
        const response = await fetch("/api/recipe-tags", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "preview", offset, limit: PREVIEW_BATCH_SIZE }),
        });
        const data = await parseJsonResponse<PreviewResponse>(response);
        if (!response.ok) throw new Error(data.error || "标签预览生成失败");

        total = data.total ?? collected.length;
        if (data.mode === "ai") {
          usedAi = true;
          resolvedModel = data.model || resolvedModel;
        } else {
          usedFallback = true;
        }
        if (data.warning && !firstWarning) firstWarning = data.warning;

        const batchItems = Array.isArray(data.items) ? data.items : [];
        collected.push(...batchItems);
        setProgress({ done: collected.length, total });

        if (!data.hasMore || data.nextOffset === null || data.nextOffset === undefined || !batchItems.length) {
          break;
        }
        offset = data.nextOffset;
      }

      const finalChanged = collected.filter((item) => item.changed).length;
      const summary: PreviewResponse = {
        mode: usedAi ? "ai" : "local-fallback",
        model: usedAi ? resolvedModel : "local-rules",
        warning: firstWarning || undefined,
        total: collected.length,
        changedCount: finalChanged,
        items: collected,
      };
      setPreview(summary);
      setItems(collected);

      const modeLabel = usedAi && usedFallback
        ? "通义千问 AI（部分批次自动回退本地规则）"
        : usedAi
          ? "通义千问 AI"
          : "本地规则";
      onNotice(
        firstWarning && !usedAi
          ? firstWarning
          : `已完成 ${collected.length} 道菜标签分析（${modeLabel}），其中 ${finalChanged} 道有更新`,
      );
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "标签分析失败，请稍后重试");
    } finally {
      setLoading(false);
      setProgress(null);
    }
  };

  const toggleDishTag = (dishId: string, tag: StandardDietaryTag) => {
    setItems((current) => current.map((item) => {
      if (item.id !== dishId) return item;
      const next = new Set<StandardDietaryTag>(item.suggestedTags);
      if (next.has(tag)) {
        next.delete(tag);
      } else {
        if (SPICE_TAGS.has(tag)) {
          SPICE_TAGS.forEach((spice) => next.delete(spice));
        }
        if (tag === "海鲜" || tag === "含猪肉" || tag === "含牛羊") next.delete("素食");
        if (tag === "素食") { next.delete("海鲜"); next.delete("含猪肉"); next.delete("含牛羊"); }
        next.add(tag);
      }
      const ordered = STANDARD_DIETARY_TAGS.filter((candidate) => next.has(candidate));
      return {
        ...item,
        suggestedTags: ordered,
        changed: JSON.stringify(item.currentTags) !== JSON.stringify(ordered),
      };
    }));
  };

  const applyAll = async () => {
    if (!items.length || applying) return;
    setApplying(true);
    try {
      const response = await fetch("/api/recipe-tags", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "apply",
          updates: items.map((item) => ({ id: item.id, dietary: item.suggestedTags })),
        }),
      });
      const data = await parseJsonResponse<{ ok?: boolean; updated?: number; backupFile?: string; error?: string }>(response);
      if (!response.ok || !data.ok) throw new Error(data.error || "批量写入标签失败");
      setPreview(null);
      setItems([]);
      onApplied();
      onNotice(`已规范并保存 ${data.updated || items.length} 道菜的标签（已自动备份数据库）`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "批量写入标签失败，原数据未变动");
    } finally {
      setApplying(false);
    }
  };

  const changedCount = items.filter((item) => item.changed).length;
  const visibleItems = onlyChanged ? items.filter((item) => item.changed) : items;

  return (
    <section className="tag-normalizer panel" aria-labelledby="tag-normalizer-title">
      <div className="panel-title">
        <div>
          <span>STANDARD DIETARY TAGS · AI</span>
          <h2 id="tag-normalizer-title">一键 AI 规范菜品标签</h2>
        </div>
        <small>固定 9 标签 · 分批分析 · 先预览后写入</small>
      </div>
      <div className="tag-normalizer-intro">
        <p>统一使用以下 9 个标准标签，自动清理重复的“素食/可素食”与冗长括号说明；只更新标签，不改动菜品照片、做法与上下架状态。</p>
        <div className="tag-normalizer-pool" aria-label="标准标签池">
          {STANDARD_DIETARY_TAGS.map((tag) => <span key={tag}>{tag}</span>)}
        </div>
        <div className="tag-normalizer-actions">
          <button type="button" className="primary-button" onClick={() => void runPreview()} disabled={loading || applying}>
            {loading
              ? progress && progress.total > 0
                ? `AI 正在分批分析（${progress.done} / ${progress.total} 道）…`
                : "AI 正在分批分析菜品标签…"
              : preview
                ? "重新 AI 分析预览"
                : "一键 AI 规范全部菜品标签"}
            <span>→</span>
          </button>
          {preview && (
            <button type="button" className="quiet" onClick={() => { setPreview(null); setItems([]); }} disabled={applying}>
              收起预览
            </button>
          )}
        </div>
      </div>

      {preview && (
        <div className="tag-normalizer-preview">
          <div className="tag-normalizer-summary">
            <div>
              <strong>共分析 {items.length} 道菜，其中 {changedCount} 道标签将更新</strong>
              <small>来源：{preview.mode === "ai" ? `通义千问 (${preview.model})` : "本地菜谱规则"} · 点选下方标签可手动微调</small>
            </div>
            <div className="tag-normalizer-filter">
              <button type="button" className={onlyChanged ? "active" : ""} onClick={() => setOnlyChanged(true)}>只看有变化 ({changedCount})</button>
              <button type="button" className={!onlyChanged ? "active" : ""} onClick={() => setOnlyChanged(false)}>查看全部 ({items.length})</button>
            </div>
          </div>

          <div className="tag-normalizer-list">
            {visibleItems.length === 0 ? (
              <p className="tag-normalizer-empty">所有菜品标签都已符合标准，无需修改。</p>
            ) : visibleItems.map((item) => (
              <article className={`tag-normalizer-row${item.changed ? " is-changed" : ""}`} key={item.id}>
                <div className="tag-normalizer-dish">
                  <strong>{item.name}</strong>
                  <small>{item.category} · 原标签：{item.currentTags.length ? item.currentTags.join("、") : "无"}</small>
                </div>
                <div className="tag-normalizer-pills" role="group" aria-label={`${item.name}的规范标签`}>
                  {STANDARD_DIETARY_TAGS.map((tag) => (
                    <button
                      type="button"
                      key={tag}
                      className={item.suggestedTags.includes(tag) ? "active" : ""}
                      onClick={() => toggleDishTag(item.id, tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </article>
            ))}
          </div>

          <div className="tag-normalizer-footer">
            <button type="button" className="primary-button" onClick={() => void applyAll()} disabled={applying || !items.length}>
              {applying ? "正在自动备份并写入…" : `确认批量写入 ${items.length} 道菜的规范标签`}
              <span>✓</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
