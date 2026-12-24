# GitHub Pages 部署

本平台是純 HTML、CSS 與 JavaScript 靜態網站，不需要部署 Streamlit、Python 或其他後端。

## 發布

1. 將 `index.html`、`app.js` 與 `biostatistics_demo.csv` 放在 GitHub 儲存庫根目錄。
2. 在儲存庫 **Settings → Pages → Build and deployment** 選擇 **Deploy from a branch**。
3. 選擇 `main` 分支及 `/(root)` 資料夾並儲存。
4. 等待 Pages 工作完成後，從 Pages 設定顯示的網址開啟網站。本儲存庫的專案網站網址為 `https://yiy26063.github.io/-/`。

網站以相對路徑載入本機程式，適用於 GitHub Pages 的專案子路徑。CSV 與 Excel 檔案在使用者瀏覽器中讀取，統計及繪圖亦在瀏覽器執行；網站不會將研究檔案上傳至應用伺服器。Excel、統計與繪圖程式庫透過 CDN 載入，因此瀏覽器需要網際網路連線。圖表設定可分別套用到研究圖、存活曲線、Cox 及 ROC 圖。

更新 `app.js` 時，請同步變更兩份 `index.html` 中 `app.js?v=...` 的版本值，讓使用者的瀏覽器重新取得最新版程式，而不是重用快取。

## 本機預覽

可直接開啟 `index.html`，或在資料夾執行 `python3 -m http.server 8000`，再瀏覽 `http://localhost:8000/`。

## 研究資料提醒

本平台提供的示範資料為合成資料。使用者仍應依機構規範及研究倫理要求，確認資料使用權限；匯入研究檔案前請先閱讀並遵守瀏覽器、網路及第三方 CDN 的資料政策。
