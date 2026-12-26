# 红中研习 v0.1
本地离线红中麻将训练/复盘原型，不使用真人平台的实时数据、自动操作或金钱交易。
- 已确认规则：四红中赖子，允许吃上家、碰杠，只自摸胡。
- 其余待确认：是否仅万筒条+4红中（112张，原型假设）、七对、四张是否作两对、红中能否打出、杠牌结算和牌局终止条件；目前前三项有配置。暂不支持抢杠、计分、特殊胡法或防守概率。
- 本版自摸概率以全部未知牌均匀随机为假设，只报告听牌时下次摸到有效牌及固定等待三次摸牌的概率；不是整局胜率，不模拟其他玩家反应/改变等待。明杠仅分析补牌前状态；不声称综合最优。
- 牌型引擎原创：按花色枚举目标面子及雀头，动态规划组合，红中填缺口；与训练界面解耦。
- npm test；npm start（无第三方运行时依赖）。
- 下一阶段：参考 [LiteRT](https://github.com/google-ai-edge/litert)（Apache-2.0）与 [官方样例](https://github.com/google-ai-edge/litert-samples) 实现 Android 本地推理。评估 [Mahjong-YOLO](https://github.com/nikmomo/Mahjong-YOLO)（代码 MIT；训练数据、权重及 YOLO 底层许可须分别审核），真实照片验证模型后才集成；不下载或发布不明确权重。MIT [mahjong-utils](https://github.com/ssttkkl/mahjong-utils) 和 [xiangting](https://github.com/Apricot-S/xiangting) 为日麻牌效的参考与无赖子交叉验证候选，不直接套用赖子。APK 暂未构建；当前 wPhix 未检测到 Android SDK/Gradle。
