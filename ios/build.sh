set -eu
cd "$(dirname "$0")"
: "${TG_API_ID:?}" "${TG_API_HASH:?}" "${TEAM_ID:?}"
folder=$(mktemp -d "$PWD/ios.XXXXXXXX")
git clone --depth 1 --branch release-11.10 https://github.com/TelegramMessenger/Telegram-iOS.git "$folder"
cd "$folder"
test "$(git rev-parse HEAD)" = 587ac7bf00aa80c8ce3719abdb84e6a4e40342ae
git submodule update --init --recursive --jobs 4
python3 ../build.py
