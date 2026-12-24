# 公開部署（自有主機）

此套件包含生物統計繪圖平台與合成示範資料，不含任何病患資料。

## 部署前準備

- 一台可從網際網路連線的 Linux 主機與網域名稱。
- 網域 DNS 指向主機，並允許外部連入 TCP 80/443。
- 主機已安裝 Python 3、Caddy 與 unzip。

本套件設定成公開存取，任何人都能開啟網址，不需要密碼。若要只讓特定人員使用，請先在 Caddy 加上存取控制再開放外網。

## 安裝

將 `public-deploy.zip` 傳到主機，解壓縮到 `/var/www/dashboard`。只部署此 ZIP 的內容，不要把原始資料夾或任何臨床 Excel 一併上傳。

在主機執行：

```sh
cd /var/www/dashboard
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

將 `Caddyfile.example` 複製到 Caddy 設定位置，將 `your-domain.example` 改成你的網域，並確認靜態網站目錄為 `/var/www/dashboard`。重新載入 Caddy。

安裝 `stats-app.service.example` 為 systemd 服務前，將 `YOUR_LINUX_USER` 換成主機上的一般使用者。接著執行：

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now stats-app
```

DNS 與 HTTPS 憑證設定完成後，開啟整合平台首頁；工作台亦可直接用子路徑開啟：

- 整合平台（首頁內嵌統計工作台）：`https://你的網域/`
- 直接開啟工作台：`https://你的網域/stats/`

## 資料與安全

預設資料是合成生物統計 CSV。統計工作台的上傳檔案會送到這台主機處理；不要上傳未經授權的病患或其他敏感資料。公開模式沒有登入保護，請勿在工作台中放置機密資料。
