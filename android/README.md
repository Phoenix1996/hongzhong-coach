# Android wrapper v0.2 (源码已实现，待实际构建)
JDK17、Android SDK platform35、Gradle 8.9、Android Gradle plugin 8.7.3。执行 gradle :app:assembleDebug。
仅本地 HTTPS asset；没有 INTERNET 权限，摄像头主动授权，仅视频，系统图片选择器。本地导入经固定 SHA256 验证的原始 YOLO26n ONNX（AGPL-3.0 权重，不随 APK 分发、未提交仓库），模型存 app 私有目录；ORT Android 1.23.2 运行，无照片持久化、无云端推理。官方源和 SHA 见 vision/DETECTOR-PROBE.md。
步骤：安装 debug APK（尚未生成）→在项目源下载指定模型文件→应用内导入→开启相机或照片→拖动框定手区/四家弃牌、各家公开副露→核对张数、识别结果与低置信度纠正→确认后计算。默认手区近景增强；完整桌面视野才允许覆盖公开牌，未知/重复/不完整时不自动更新。
测试：17项 Node 规则/区域/稳定帧测试；390px隔离浏览器模拟候选图片、牌区导入及假摄像头启动停止。Java/Android原生实际编译、真机帧率与独立斜视照片准确率仍待验证。用户确认不使用可能收费的 GitHub Actions 构建。