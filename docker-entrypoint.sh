#!/bin/sh

# Set default values if not provided
export AP_APP_TITLE="${AP_APP_TITLE:-ThinkFleet}"
export AP_FAVICON_URL="${AP_FAVICON_URL:-/favicon.png}"
export AP_DESCRIPTION="${AP_DESCRIPTION:-AI that acts. Connect your apps, automate workflows, and let AI agents handle the rest.}"
export AP_OG_IMAGE="${AP_OG_IMAGE:-/og-image.png}"
export AP_BASE_URL="${AP_BASE_URL:-https://app.thinkfleet.ai}"

# Debug: Print environment variables
echo "AP_APP_TITLE: $AP_APP_TITLE"
echo "AP_FAVICON_URL: $AP_FAVICON_URL"

# Process environment variables in index.html BEFORE starting services
envsubst '${AP_APP_TITLE} ${AP_FAVICON_URL} ${AP_DESCRIPTION} ${AP_OG_IMAGE} ${AP_BASE_URL}' < /usr/share/nginx/html/index.html > /usr/share/nginx/html/index.html.tmp && \
mv /usr/share/nginx/html/index.html.tmp /usr/share/nginx/html/index.html


# Start Nginx server
nginx -g "daemon off;" &

# Start backend server
if [ "$AP_CONTAINER_TYPE" = "APP" ] && [ "$AP_PM2_ENABLED" = "true" ]; then
    echo "Starting backend server with PM2 (APP mode)"
    pm2-runtime start packages/server/api/dist/src/bootstrap.js --name "activepieces-app" --node-args="--enable-source-maps" -i 0
else
    echo "Starting backend server with Node.js (WORKER mode or default)"
    node --enable-source-maps packages/server/api/dist/src/bootstrap.js
fi