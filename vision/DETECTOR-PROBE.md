# 2026-12-26 识别模型实测与采用边界

## 数据与候选
- [Mahjong-YOLO](https://github.com/nikmomo/Mahjong-YOLO) 的 2026-12 YOLO26n ONNX。模型元数据真实 AGPL-3.0（Ultralytics）；仓库代码 MIT 不等于权重 MIT。个人本地试验使用；正式分发/集成须遵守模型和相关代码许可证，暂不把权重提交入仓库。下载官方 raw URL `https://raw.githubusercontent.com/nikmomo/Mahjong-YOLO/c0d407dded10cf7312c95622cb3e3885ed075ae0/models/nano/mahjong-yolo26n.onnx`，实测 9,888,272 bytes，SHA256 e810bd3017181b5ed60696bbe23148a8750b1654a25567818fbf0a336c6cffe0。只使用 ONNX，不运行未审查第三方 pickle。
- ONNX input [1,3,640,640] float32 RGB letterbox /255; output [1,42,8400]，4 个 xywh 和 38 类概率，无内置 NMS。元数据 names 映射须读取而非猜测。红五统一为普通五，7z 映射红中，风/白发/UNKNOWN 标为不支持，不默认为红中。图像和摄像头不上传。
- [Kaggle 实体照片](https://www.kaggle.com/datasets/shinz114514/mahjong-hand-photos-taken-with-mobile-camera)公开 API 返回 MIT、257 张 PNG、2.229GB，无标注文件。仅下载 000001、000004 两张并缩放至长边 ≤1100、高≤800；原图及缩图均不提交。此数据源与模型作者所用来源相同，不能用作独立泛化评测。

## 本地真实结果
- 原创超轻线性 INT8 试验（44,544字节权重，141,638字节JSON）：522个合成测试样本 top1 68.8%，80%置信度覆盖47.3%，有置信度样本准确91.1%；真实 000004 手工标注 14 张切块仅对2张，高置信度8张只对1张。明确否决，不进入应用。
- 公开 YOLO26n ONNX + ONNX Runtime 1.23.2 CPU 两线程：000004 实体手牌 14 张正确识别（含红五转普通五），另有画面底部 1 个低置信度白板候选，与牌区边界分离；云端 CPU 单次推理约189.7ms，不含相机采集/定位/真实手机开销。000001 斜视全桌检测 27 个候选，前排手牌和部分公开牌可见，远处牌尺寸小导致漏检；无完整标注不报全桌准确率。这是同源试验，不等于真实普遍准确率。
- 使用 `python vision/eval_detector.py <手动下载ONNX> <本地图片...> --out <私有临时目录>` 复现。脚本只输出本地标记图与检测框，模型权重不入库。
- 下一步：先实现端侧 ONNX Runtime Android（或待校准 INT8 LiteRT）、逐区 ROI/几何矫正、手牌与四家牌海分区，分区尺寸小优先；相机帧稳定去重，低置信度/牌区覆盖不足请人工校正。必须用未出现在作者数据集的实体斜视照片及用户授权游戏截图，实机统计逐牌准确率/整手精确率、漏识及端到端帧率。未达到门槛不得给自动出牌依据。
- APK 源码外壳已存在，实际构建待开发工具链；云端 JRE存在但未检测到 JDK compiler/SDK/Gradle，私库普通 git clone 在云端无认证，GitHub connector可读取/写入已授权仓库。不能宣称已安装或可识牌。