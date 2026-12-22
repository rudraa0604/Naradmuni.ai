"use client";

import { useEffect, useRef, useState } from "react";
import {
  getBinanceStreamInterval,
  normalizeBinancePair,
  type TerminalCandleDTO,
  type TerminalMarket,
  type TerminalTimeframe,
} from "./chartUtils";

const WS_BASE = (process.env.NEXT_PUBLIC_BINANCE_WS_URL || "wss://stream.binance.com:9443/ws").replace(/\/$/, "");

export function useBinanceLiveKline(params: {
  enabled: boolean;
  market: TerminalMarket;
  symbol: string;
  timeframe: TerminalTimeframe;
}) {
  const { enabled, market, symbol, timeframe } = params;
  const [liveCandle, setLiveCandle] = useState<TerminalCandleDTO | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [receivingTicks, setReceivingTicks] = useState(false);
  const [wsFailed, setWsFailed] = useState(false);
  const staleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!enabled || market !== "CRYPTO" || !symbol) {
      const resetTimer = setTimeout(() => {
        setLiveCandle(null);
        setWsConnected(false);
        setReceivingTicks(false);
        setWsFailed(false);
      }, 0);
      return () => clearTimeout(resetTimer);
    }

    let closedByUser = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    const pair = normalizeBinancePair(symbol).toLowerCase();
    const streamInterval = getBinanceStreamInterval(timeframe);
    const streamUrl = `${WS_BASE}/${pair}@kline_${streamInterval}`;

    const connect = () => {
      if (closedByUser) return;
      try {
        ws = new WebSocket(streamUrl);
      } catch {
        setWsFailed(true);
        setReceivingTicks(false);
        return;
      }

      ws.onopen = () => {
        if (closedByUser) return;
        attempts = 0;
        setWsConnected(true);
        setWsFailed(false);
      };

      ws.onmessage = (event) => {
        if (closedByUser) return;
        try {
          const msg = JSON.parse(String(event.data));
          const k = msg?.k;
          if (!k) return;
          setReceivingTicks(true);
          if (staleTimerRef.current) clearTimeout(staleTimerRef.current);
          staleTimerRef.current = setTimeout(() => {
            setReceivingTicks(false);
          }, 15000);

          setLiveCandle({
            symbol: String(msg.s || pair.toUpperCase()),
            exchange: "BINANCE",
            asset_class: "crypto",
            timeframe,
            timestamp: new Date(Number(k.t)).toISOString(),
            open: Number(k.o),
            high: Number(k.h),
            low: Number(k.l),
            close: Number(k.c),
            volume: Number(k.v),
            currency: "USDT",
            source: "binance-ws",
            data_state: "LIVE",
            delay_seconds: 0,
            as_of: new Date().toISOString(),
          });
        } catch {
          // Ignore malformed frame safely
        }
      };

      ws.onerror = () => {
        if (closedByUser) return;
        setWsConnected(false);
        setReceivingTicks(false);
      };

      ws.onclose = () => {
        if (closedByUser) return;
        setWsConnected(false);
        setReceivingTicks(false);
        attempts += 1;
        if (attempts >= 4) {
          setWsFailed(true);
        }
        const delay = Math.min(20000, 1500 * Math.pow(1.6, Math.min(attempts, 5)));
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (staleTimerRef.current) clearTimeout(staleTimerRef.current);
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };
  }, [enabled, market, symbol, timeframe]);

  return { liveCandle, wsConnected, receivingTicks, wsFailed };
}
