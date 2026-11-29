# MEMO AI
Pixel desktop companion + AI assistant + trading research backend. **Live trading is disabled and hard-locked.**
```
npm install && npm run build && npm test
pip install -r backend/requirements.txt && npm run test:py
npm run smoke        # Linux/xvfb check   |   npm start   # Windows app
npm run backend      # trading API on 127.0.0.1:8765
```
Open Settings in the control center to add provider keys (stored encrypted via OS keystore). See CLAUDE.md, PROJECT_STATUS.md, ARCHITECTURE.md.
