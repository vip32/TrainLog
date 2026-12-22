FROM nginxinc/nginx-unprivileged:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY manifest.webmanifest sw.js pwa.js icon-192.png icon-512.png maskable-512.png apple-touch-icon.png /usr/share/nginx/html/
COPY index.html sync.js history.js app.js fitness.js intervals.js analysis.js insights.js plan.js seasons.js planning.js style.css insights.css planning.css peaks.svg icon.svg /usr/share/nginx/html/
EXPOSE 8080
