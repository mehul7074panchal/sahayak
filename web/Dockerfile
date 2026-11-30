# Build stage
FROM node:22.23.5-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Runtime stage
FROM nginx:1.31.10-alpine
# envsubst only replaces variables that are defined, so nginx's own $uri etc. survive
ENV API_UPSTREAM=http://api:8080
COPY templates/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist/web/browser /usr/share/nginx/html
EXPOSE 80
