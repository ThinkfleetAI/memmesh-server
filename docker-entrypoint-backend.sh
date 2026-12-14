#!/bin/sh

echo "Container type: ${AP_CONTAINER_TYPE:-WORKER_AND_APP}"

# Start backend server
if [ "$AP_CONTAINER_TYPE" = "APP" ] && [ "$AP_PM2_ENABLED" = "true" ]; then
    echo "Starting backend server with PM2 (APP mode, cluster)"
    pm2-runtime start packages/server/api/dist/src/bootstrap.js --name "flobyte-app" --node-args="--enable-source-maps" -i 0
elif [ "$AP_CONTAINER_TYPE" = "APP" ]; then
    echo "Starting backend server with Node.js (APP mode)"
    node --enable-source-maps packages/server/api/dist/src/bootstrap.js
elif [ "$AP_CONTAINER_TYPE" = "WORKER" ]; then
    echo "Starting backend server with Node.js (WORKER mode)"
    node --enable-source-maps packages/server/api/dist/src/bootstrap.js
else
    echo "Starting backend server with Node.js (WORKER_AND_APP mode)"
    node --enable-source-maps packages/server/api/dist/src/bootstrap.js
fi
