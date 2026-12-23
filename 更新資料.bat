@echo off
chcp 65001 >nul
echo ==========================================
echo   賽馬娘純公式種馬工具 - 更新 CSV 資料
echo ==========================================
python "%~dp0build_data.py"
if %errorlevel% neq 0 (
    echo [錯誤] 無法執行 Python，請確認已安裝 Python，或直接在網頁「我的支援卡庫 / 資料更新」中拖入新版 CSV 檔案！
    pause
    exit /b 1
)
echo.
echo 完成！現在可以直接打開 index.html 使用最新資料。
pause
