# ChessMotes Deployment Checklist

## 🔐 Security Requirements

### 1. Environment Variables Setup

First, copy the template to create your `.env` file:
```bash
cp .env.example .env
```

Edit `.env` with your actual values:
```
# OAuth 2.0 Chess.com Credentials
CHESS_COM_CLIENT_ID=***
CHESS_COM_CLIENT_SECRET=***
OAUTH_REDIRECT_URI=http://localhost:3000/auth/callback

# JWT Secret (generate once, never change)
JWT_SECRET=***

# Server Configuration
NODE_ENV=development
PORT=8080
HOST=localhost

# Database Paths
DATABASE_PATH=./database.json
ANALYTICS_PATH=./analytics.json

# WebSocket
WS_PORT=8081
WS_PROTOCOL=ws
WS_HOST=localhost

# Production
PRODUCTION_URL=https://your-domain.com
EXTENSION_ID=your_chrome_extension_id
```

### 2. Generate Secrets (Do This Once!)

Generate a secure JWT_SECRET:
```bash
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(64).toString('hex'))"
```

⚠️ **IMPORTANT**: Store this value in `.env` file. NEVER change it after going to production, or all user tokens will be invalidated.

### 3. Chess.com OAuth Credentials

1. Fill the request form: https://forms.gle/7Ai8UZCJMZkCVvxn9
2. Wait for approval (usually 1-2 weeks)
3. Receive `CLIENT_ID` and `CLIENT_SECRET`
4. Add to your `.env` file:
   ```
   CHESS_COM_CLIENT_ID=your_id
   CHESS_COM_CLIENT_SECRET=your_secret
   ```

## ✅ Pre-Deployment Checklist

- [ ] `.env` file created with all required values
- [ ] `.env` is listed in `.gitignore` (never commit secrets!)
- [ ] `dotenv` package installed: `npm install dotenv`
- [ ] Server validates environment variables on startup
- [ ] No hardcoded secrets in source code
- [ ] OAuth redirect URI registered in Chess.com console
- [ ] Database files backed up before deployment
- [ ] Git history cleaned of any secrets
- [ ] `.env.example` contains only placeholder values

## 🗃️ Database Setup

Your application uses JSON-based databases (created automatically on first run):

| File | Purpose |
|------|---------|
| `database.json` | User profiles, emotes, game data |
| `analytics.json` | Event tracking and statistics |

**Both files are git-ignored and created automatically.**

## 🔑 Token Management

- **Access Token Expiry**: 24 hours
- **Refresh Token Expiry**: 30 days
- **JWT Secret**: Used to sign all tokens
- **Important**: Changing `JWT_SECRET` after production invalidates all active sessions

## ⚠️ What NOT to Do

❌ Commit `.env` to Git repository  
❌ Share `JWT_SECRET` or `CHESS_COM_CLIENT_SECRET`  
❌ Change `JWT_SECRET` after production launch  
❌ Use hardcoded credentials anywhere in code  
❌ Push secrets to public repositories  
❌ Log sensitive values in console  

## 🧪 Local Testing

```bash
# 1. Copy example to .env
cp .env.example .env

# 2. Edit .env with your values
nano .env

# 3. Install dependencies
npm install

# 4. Start server
npm start

# Expected output:
# ❌ FATAL: Missing required environment variables (if .env not configured)
# ✅ Server starting... (if configured correctly)
```

## 📦 Docker Deployment

If using Docker, set environment variables via container:

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY . .
EXPOSE 8080

# Don't COPY .env - pass via environment variables
CMD ["npm", "start"]
```

Deploy with:
```bash
docker run -e CHESS_COM_CLIENT_ID=xxx \
           -e CHESS_COM_CLIENT_SECRET=xxx \
           -e JWT_SECRET=xxx \
           -e NODE_ENV=production \
           -p 8080:8080 \
           chessmotes:latest
```

## 🌐 Production Deployment

### Heroku / Railway / Render

**Do NOT use `.env` files in production.** Instead:

1. Go to your hosting platform's dashboard
2. Navigate to "Environment Variables" or "Secrets"
3. Add these variables:
   ```
   CHESS_COM_CLIENT_ID=your_id
   CHESS_COM_CLIENT_SECRET=your_secret
   JWT_SECRET=your_secret_key
   NODE_ENV=production
   PRODUCTION_URL=https://your-domain.com
   MONGO_URI=mongodb+srv://...
   ```

4. Deploy your application
5. Verify server starts with: `npm start`

### Required Production Variables

```
CHESS_COM_CLIENT_ID=<from Chess.com approval>
CHESS_COM_CLIENT_SECRET=<from Chess.com approval>
JWT_SECRET=<64 random hex characters>
NODE_ENV=production
PORT=8080
PRODUCTION_URL=https://your-production-domain.com
```

## 🔍 Validation

The server validates all required environment variables on startup:

```javascript
if (missingEnvVars.length > 0) {
  console.error('❌ FATAL: Missing required environment variables:');
  missingEnvVars.forEach(varName => {
    console.error(`   - ${varName}`);
  });
  process.exit(1);
}
```

If you see missing variables error:
1. Ensure `.env` file exists in project root
2. Verify all required variables are set
3. Check no quotes around values
4. Restart server

## 📋 Deployment Steps Summary

1. ✅ Set up `.env` with all required variables
2. ✅ Run `npm install`
3. ✅ Test locally: `npm start`
4. ✅ Commit code (NOT `.env`) to Git
5. ✅ Deploy to hosting platform
6. ✅ Set environment variables in platform dashboard
7. ✅ Verify server starts successfully
8. ✅ Monitor logs for any errors

## 🆘 Troubleshooting

### "Missing required environment variables"
- Ensure `.env` file exists in project root
- Check all values are properly set
- Restart server after changing `.env`

### "Authentication failed"
- Verify `CHESS_COM_CLIENT_ID` and `CHESS_COM_CLIENT_SECRET` are correct
- Check they're from Chess.com's approval email
- Verify `OAUTH_REDIRECT_URI` matches Chess.com console

### "Token verification failed"
- Ensure `JWT_SECRET` hasn't changed
- Check server hasn't been restarted unexpectedly
- Clear browser cache and retry login

## 📞 Support

For issues with:
- **Chess.com OAuth**: Contact Chess.com support or check their documentation
- **Deployment**: Review logs in hosting platform dashboard
- **Server errors**: Check server console for detailed error messages