#!/bin/sh
# Tells Bing (and through IndexNow, Yandex and others) about every page in the sitemap.
# Run after a deploy: sh web/guides/indexnow.sh
KEY=$(cat "$(dirname "$0")/indexnow_key.txt")
URLS=$(grep -o '<loc>[^<]*' "$(dirname "$0")/../public/sitemap.xml" | sed 's/<loc>//' | sed 's/.*/"&"/' | paste -sd, -)
curl -s -o /dev/null -w "IndexNow: %{http_code}\n" -X POST https://api.indexnow.org/indexnow -H 'Content-Type: application/json' \
  -d "{\"host\":\"wishpool.clickbrickk.com\",\"key\":\"$KEY\",\"keyLocation\":\"https://wishpool.clickbrickk.com/$KEY.txt\",\"urlList\":[$URLS]}"
