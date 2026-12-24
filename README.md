[[中文]](https://github.com/wcze/CividleTool#cividle-tool)  |  [[English]](https://github.com/wcze/CividleTool#cividle-tool-1)

--- 
---

# CivIdle Tool

CivIdle（放置文明）游戏工具集。

## 本地运行

```bash
git clone https://github.com/wcze/CividleTool
cd CividleTool
npm install
npm run dev
```

浏览器打开 <http://localhost:5173>。

伟人分配器位于 [工具箱 → 伟人分配器](http://localhost:5173/#/tool/GreatPersonPlanner)。导入本地存档后，选择目标和重置权限，对比三种兑换方式。存档不会上传。计算只包含永久伟人和智慧可改变的直接加成。

伟人规则固定在 Build 1022，位于 `src/data/greatPeople.json`，与自动同步的建筑、文明和译名数据分开维护。游戏更新时，请核对伟人资质、效果和升级成本。运行 `node tests/greatPeople.test.js` 验证。

在 [库存与补货预测](http://localhost:5173/#/tool/StockForecast) 中选择同一账号的主存档和轮换备份，可以分批添加。至少需要两份可比较的存档，建议四份以上。支持文件句柄的浏览器可通过「选择可刷新的文件」重新读取授权文件。页面只在本地处理，不上传存档或下单。

预测按当前生产和升级队列估算，未模拟未来交易、运输距离、电力与工人瓶颈。按截止时间调整倍速和余量后，可导出筛选后的 CSV。运行 `node --test tests/stockForecast.test.js` 验证。


## 同步游戏数据

数据（建筑、科技、文明、市集、价格等）来源于 CivIdle GitHub 官方仓库，运行 `npm run sync-data` 即可同步最新数据。

默认数据源为 `main` 分支，如需更换，修改 `src/data/getData/downloadFiles.js` 中的 `github_url`。

``` javascript
const github_url = "https://raw.githubusercontent.com/fishpondstudio/CivIdle/refs/heads/main";
```

## 打包

1. `npm run sync-data` 同步最新游戏数据
2. `npm run build`

---

# CivIdle Tool

A tool suite for the game CivIdle.

## Getting Started

```bash
git clone https://github.com/wcze/CividleTool
cd CividleTool
npm install
npm run dev
```

Open <http://localhost:5173> in your browser.

Open the [Great Person Planner](http://localhost:5173/#/tool/GreatPersonPlanner) to compare three exchange policies. Saves are read locally. Scores include only direct bonuses affected by permanent Great People and wisdom.

The planner uses Build 1022 rules from `src/data/greatPeople.json`. Check eligibility, effects and costs separately when updating the synced game data. Run `node tests/greatPeople.test.js` to verify the planner.

[Stock Forecast](http://localhost:5173/#/tool/StockForecast) accepts a save and rolling backups from the same account. Add at least two comparable snapshots, preferably four or more. Browsers with file handle support can reread files selected with “Link files for refresh”. Processing stays local. No files are uploaded and no orders are placed.

The forecast assumes current production and upgrade queues. Future trades, transport distance, power and worker shortages can affect results. Set the deadline, speed and margin, then export filtered rows to CSV. Run `node --test tests/stockForecast.test.js` to check the model.

## Syncing Game Data

The data (buildings, techs, civilizations, market, prices, etc.) comes from the CivIdle GitHub repository. Run `npm run sync-data` to sync the latest data.

The default source is the `main` branch. To change it, edit `github_url` in `src/data/getData/downloadFiles.js`:

```javascript
const github_url = "https://raw.githubusercontent.com/fishpondstudio/CivIdle/refs/heads/main";
```

## Build

1. `npm run sync-data` — Sync the latest game data
2. `npm run build`