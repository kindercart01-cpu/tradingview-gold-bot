import yfinance as yf
import pandas as pd
import numpy as np
import warnings
warnings.filterwarnings('ignore')

print("Fetching 10 years of Gold Futures (GC=F) data...")
df = yf.download('GC=F', period='10y', interval='1d', progress=False)
if df.empty:
    exit()
if isinstance(df.columns, pd.MultiIndex): df.columns = df.columns.droplevel(1)

# EMA 200
df['EMA200'] = df['Close'].ewm(span=200, adjust=False).mean()

# ATR 14
high_low = df['High'] - df['Low']
high_close = np.abs(df['High'] - df['Close'].shift())
low_close = np.abs(df['Low'] - df['Close'].shift())
ranges = pd.concat([high_low, high_close, low_close], axis=1)
true_range = np.max(ranges, axis=1)
df['ATR'] = true_range.rolling(14).mean()

# RSI 14
delta = df['Close'].diff()
up = delta.clip(lower=0)
down = -1 * delta.clip(upper=0)
ema_up = up.ewm(com=13, adjust=False).mean()
ema_down = down.ewm(com=13, adjust=False).mean()
rs = ema_up / ema_down
df['RSI'] = 100 - (100 / (1 + rs))

trades = []
in_position = False
entry_price = 0
sl = 0
tp = 0
side = None

for i in range(200, len(df)):
    current = df.iloc[i]
    prev = df.iloc[i-1]
    
    if in_position:
        if side == 'LONG':
            if current['Low'] <= sl:
                trades.append({'pnl': -1})
                in_position = False
            elif current['High'] >= tp:
                trades.append({'pnl': 1}) # 1:1.5 RR implies pnl depends on risk
                in_position = False
        else:
            if current['High'] >= sl:
                trades.append({'pnl': -1})
                in_position = False
            elif current['Low'] <= tp:
                trades.append({'pnl': 1})
                in_position = False
        continue

    # Long: Trend is UP, RSI crosses above 30 from below
    is_long = current['Close'] > current['EMA200'] and prev['RSI'] <= 35 and current['RSI'] > 35
    
    # Short: Trend is DOWN, RSI crosses below 70 from above
    is_short = current['Close'] < current['EMA200'] and prev['RSI'] >= 65 and current['RSI'] < 65
    
    if is_long:
        entry_price = current['Close']
        sl = entry_price - (current['ATR'] * 1.5)
        tp = entry_price + (current['ATR'] * 1.0)
        side = 'LONG'
        in_position = True
        
    elif is_short:
        entry_price = current['Close']
        sl = entry_price + (current['ATR'] * 1.5)
        tp = entry_price - (current['ATR'] * 1.0)
        side = 'SHORT'
        in_position = True

wins = sum(1 for t in trades if t['pnl'] > 0)
losses = sum(1 for t in trades if t['pnl'] < 0)
total = wins + losses
winrate = (wins / total) * 100 if total > 0 else 0

print("="*40)
print(" 10-YEAR DAILY BACKTEST REPORT")
print(f"Total Trades : {total}")
print(f"Wins         : {wins}")
print(f"Losses       : {losses}")
print(f"Win Rate     : {winrate:.2f}%")
print("="*40)
