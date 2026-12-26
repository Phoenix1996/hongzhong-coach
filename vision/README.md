# 轻量识别路线
* 28种已知牌 + 未知拒识类别；96×96 tiny depthwise CNN，INT8 全整数量化；以模型大小、分场景 held-out 精度和真机耗时为门槛。
* 整张图片先做牌框定位/透视校正，再调用分类器；手机截图与实物照片均需要独立验证。Android CameraX/LiteRT 为后续原生实现，可参考官方 Apache-2.0 样例：https://github.com/google-ai-edge/litert-samples 。
* 用户主摄像头仅在点击开启时授权，后置相机预览；5.5 FPS 上限，三帧一致才输出手牌候选，低置信度拒识，不自动覆盖人工牌面。相机停止/页面隐藏立即释放，不保存录像。
* 数据来源候选：Roboflow Mahjong Detection CC BY 4.0（https://universe.roboflow.com/jon-chan-gnsoa/mahjong-baq4s），先审查原始来源及授权、类标和场景，不使用账号上传个人照片。Camerash/mahjong-dataset 标称 MIT 但 README 明示从 Google/eBay/Alibaba 抓取，暂不采用原始图片。游戏 UI 截图使用用户自备且授权的样本做本地训练复盘，不能假定第三方游戏美术可再分发。
* 检测、透视校正与模型运行时尚未集成；浏览器当前提供可操作的相机/图片输入和稳定帧契约，但没有模型时明确提示，绝不返回假识别。
* `python vision/train.py <dataset>` 需 TensorFlow + NumPy，目录见脚本。训练/验证按原始图像来源/牌组/游戏主题分组；脚本拒绝重复 SHA 跨划分。

- 12/26 用户确认倾斜视角，手牌侧立、四方弃牌平放、公开副露须独立检测定位。候选四角点透视矫正后分类；单帧输出 zones + completeZones。完整快照整体替换避免重复计数，部分画面只导入手牌、不清空已有牌海。识别仍需真实斜视样本、实际定位模型与手机测量。