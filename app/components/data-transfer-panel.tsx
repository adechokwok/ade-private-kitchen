"use client";

import type { ChangeEvent } from "react";
import { BackupStatusPanel } from "./backup-status-panel";

export function DataTransferPanel({
  importing,
  onExport,
  onImport,
}: {
  importing: boolean;
  onExport: () => void;
  onImport: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <section className="data-transfer-workspace" aria-labelledby="data-transfer-title">
      <section className="data-transfer-hero panel">
        <div>
          <span>BACKUP & MIGRATION</span>
          <h2 id="data-transfer-title">把整间小厨房带走</h2>
          <p>导出或导入菜谱、分类、饭局、邀请、库存、餐桌日记和全部照片。导入失败会自动回滚，当前云端会话密钥不会被覆盖。</p>
        </div>
        <div className="data-transfer-mark" aria-hidden="true">↔</div>
      </section>
      <div className="data-transfer-grid">
        <article className="data-transfer-card panel">
          <span className="data-transfer-icon">↓</span>
          <div>
            <span>EXPORT ALL DATA</span>
            <h3>导出全部数据</h3>
            <p>生成一个 ZIP 压缩包，包含 SQLite 业务数据与 uploads 下的所有原图、缩略图和元数据。适合下载到电脑或另一台服务器。</p>
          </div>
          <button type="button" className="primary-button" onClick={onExport}>导出 ZIP <span>→</span></button>
        </article>
        <article className="data-transfer-card panel">
          <span className="data-transfer-icon">↑</span>
          <div>
            <span>IMPORT BACKUP</span>
            <h3>导入备份</h3>
            <p>选择之前导出的 ZIP，整体替换当前业务数据和照片。导入前会自动备份当前 SQLite，SESSION_SECRET 等运行时密钥始终保留。</p>
          </div>
          <label className={`primary-button data-import-picker${importing ? " is-loading" : ""}`}>
            <input type="file" accept=".zip,application/zip" disabled={importing} onChange={onImport} />
            {importing ? "正在导入…" : "选择 ZIP 导入"}
            <span>→</span>
          </label>
        </article>
      </div>
      <BackupStatusPanel />
      <section className="data-transfer-notes panel">
        <strong>迁移前请确认</strong>
        <ul>
          <li>导入会替换当前菜谱、订单、邀请、采购和照片；请只选择可信的阿德小厨房导出包。</li>
          <li>导入期间不要关闭页面或重启容器；完成后建议重新打开主厨工作台确认数据。</li>
          <li>导出的压缩包可直接保存到电脑、云服务器或 NAS，不包含密码、会话密钥和 API Key。</li>
        </ul>
      </section>
    </section>
  );
}
