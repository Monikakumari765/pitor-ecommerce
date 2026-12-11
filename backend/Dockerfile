FROM golang:1.23-alpine AS builder

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN mkdir -p /app && CGO_ENABLED=0 GOOS=linux go build -o /app/server ./cmd/server

FROM alpine:latest

WORKDIR /app
RUN addgroup -S pitor && adduser -S -G pitor pitor
COPY --from=builder /app/server /app/server
COPY --from=builder /src/migrations/ /app/migrations/
EXPOSE 8080
USER pitor
ENTRYPOINT ["/app/server"]
