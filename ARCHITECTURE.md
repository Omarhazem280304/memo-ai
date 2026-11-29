# ARCHITECTURE
Electron main (settings, tray, overlay, IPC allow-list, fullscreen watcher, AI router, memory, permissions) ⇄ preload bridge (named channels only) ⇄ renderers (overlay canvas companion; control center).
Trading backend is a separate Python process (FastAPI on 127.0.0.1): data → strategies → backtest/validation → registry (research→candidate→production, human approval) → ExecutionEngine (deterministic, RiskEngine on every order, hash-chained audit) → Broker (Paper only; LiveBrokerAdapter has no implementation). LiveGate + DEVELOPMENT_HARD_LOCK guard live mode. The LLM only sees AssistantTradingFacade.
Sprites: Grid raster → person (32x44) → scene frames (64x56) → 19 states.
