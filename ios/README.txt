Libre для iPhone 6 (iOS 12)

Экспериментальная сборка Telegram-iOS 11.10 без расширений. Вход и работа на устройстве пока не проверены.
В Settings → Secrets and variables → Actions добавьте TG_API_ID, TG_API_HASH и IPA_KEY как Repository secrets. Для IPA_KEY выполните python -c "import secrets; print(secrets.token_hex(32))" и сохраните результат в менеджере паролей.
Каждый push в ios-12 запускает сборку в публичном репозитории. При смене секретов повторите запуск через Re-run jobs.
В Actions скачайте Libre6-encrypted в течение суток. Распакуйте файл .enc в папку ios. В этой папке выполните python -m pip install cryptography и python seal.py decrypt, затем введите IPA_KEY. Полученный Libre6-unsigned.ipa требует отдельной подписи устройства.
