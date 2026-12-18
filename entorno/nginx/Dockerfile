FROM nginx:1.27-alpine

# Configuración del sitio y contenido estático
COPY default.conf /etc/nginx/conf.d/default.conf
COPY templates/ /etc/nginx/templates/
COPY html/ /usr/share/nginx/html/

EXPOSE 80
