# Build stage
FROM mcr.microsoft.com/dotnet/sdk:11.0.100 AS build
WORKDIR /src
COPY Sahayak.Api/Sahayak.Api.csproj Sahayak.Api/
RUN dotnet restore Sahayak.Api/Sahayak.Api.csproj
COPY Sahayak.Api/ Sahayak.Api/
RUN dotnet publish Sahayak.Api/Sahayak.Api.csproj -c Release -o /app --no-restore

# Test stage (not part of the normal build): run with
#   docker build --target test ./api
# Alpine + globalization-invariant mode, exactly like the runtime image, so
# Devanagari / Gujarati handling is proven where it really runs.
FROM mcr.microsoft.com/dotnet/sdk:11.0.100-alpine3.24 AS test
ENV DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=true
WORKDIR /src
COPY . .
RUN dotnet test Sahayak.Api.Tests/Sahayak.Api.Tests.csproj --logger "console;verbosity=normal"

# Runtime stage (Alpine: ships busybox wget for the compose healthcheck)
FROM mcr.microsoft.com/dotnet/aspnet:11.0.0-alpine3.24
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=8080
RUN mkdir -p /data && chown "$APP_UID" /data
COPY --from=build /app .
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Sahayak.Api.dll"]
