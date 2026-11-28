# Development image for the React app: runs the Vite dev server with hot reload.
FROM node:22-slim

WORKDIR /app

# Install dependencies in their own layer, so Docker reuses it when only code changes.
# npm ci installs exactly what package-lock.json says (here: the Linux builds of
# native tools like esbuild/rolldown, which differ from the Windows ones on your PC).
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5173
CMD ["npm", "run", "dev"]
