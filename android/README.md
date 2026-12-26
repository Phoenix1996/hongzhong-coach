# Android wrapper v0.2 (源码已实现，待实际构建)
JDK17、Android SDK platform35、Gradle 8.9、Android Gradle plugin 8.7.3。执行 gradle :app:assembleDebug。
仅本地 HTTPS asset；WebView 阻止网络，原生更新检查仅访问指定公开 GitHub Releases，摄像头主动授权，仅视频，系统图片选择器。本地导入经固定 SHA256 验证的原始 YOLO26n ONNX（AGPL-3.0 权重，不随 APK 分发、未提交仓库），模型存 app 私有目录；ORT Android 1.23.2 运行，无照片持久化、无云端推理。官方源和 SHA 见 vision/DETECTOR-PROBE.md。
步骤：安装 debug APK（尚未生成）→在项目源下载指定模型文件→应用内导入→开启相机或照片→拖动框定手区/四家弃牌、各家公开副露→核对张数、识别结果与低置信度纠正→确认后计算。默认手区近景增强；完整桌面视野才允许覆盖公开牌，未知/重复/不完整时不自动更新。
测试：19项 Node 规则/区域/稳定帧测试；390px隔离浏览器模拟候选图片、牌区导入及假摄像头启动停止。Java/Android原生实际编译、真机帧率与独立斜视照片准确率仍待验证。用户后续明确公开整个仓库，允许只使用公开仓库免费标准 runner；首次0.2源码构建真实通过（Actions 51924018667），77MB，多 ABI；本轮改为 arm64-v8a 并接实际升级校验，待再次真实构建。