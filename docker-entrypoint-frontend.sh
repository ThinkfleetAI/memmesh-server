#!/bin/sh

# Set default values if not provided
export AP_APP_TITLE="${AP_APP_TITLE:-ThinkFleet}"
export AP_FAVICON_URL="${AP_FAVICON_URL:-/favicon.png}"
export AP_DESCRIPTION="${AP_DESCRIPTION:-AI that acts. Connect your apps, automate workflows, and let AI agents handle the rest.}"
export AP_OG_IMAGE="${AP_OG_IMAGE:-/og-image.png}"
export AP_BASE_URL="${AP_BASE_URL:-https://app.thinkfleet.ai}"
export API_BACKEND_URL="${API_BACKEND_URL:-flobyte-api-service:3000}"

# Process environment variables in index.html
envsubst '${AP_APP_TITLE} ${AP_FAVICON_URL} ${AP_DESCRIPTION} ${AP_OG_IMAGE} ${AP_BASE_URL}' < /usr/share/nginx/html/index.html > /usr/share/nginx/html/index.html.tmp && \
mv /usr/share/nginx/html/index.html.tmp /usr/share/nginx/html/index.html

# Process nginx config template (only substitute API_BACKEND_URL, leave nginx vars alone)
envsubst '${API_BACKEND_URL}' < /etc/nginx/nginx.conf.template > /etc/nginx/nginx.conf

echo "Starting Nginx (frontend)"
echo "API backend: ${API_BACKEND_URL}"

# Start Nginx in foreground
nginx -g "daemon off;"
