# 0002: Docker deployment with PostgreSQL on the server

Date: 2026-12-23. Status: proposed, needs the head's approval. Replaces the hosting line in 0001.

- The whole system runs with Docker Compose on one VPS, so it can move to another server easily.
- PostgreSQL runs in a container on the same VPS instead of a managed database.
- Caddy serves the panels and handles HTTPS instead of Nginx and Certbot. Certificates need no setup when the server changes. On a server that already runs Nginx for other sites, that Nginx handles HTTPS and passes requests to Caddy.
- We are now responsible for database backups. They must also be copied off the server.
