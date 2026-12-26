# Android wrapper v0.1.1 (未构建)
JDK17、Android SDK platform35、Gradle 8.9、Android Gradle plugin 8.7.3。打开此目录后执行 gradle :app:assembleDebug。
WebView 仅拦截本地 HTTPS asset 白名单、没有 INTERNET 权限；摄像头必须由用户主动点开、校验 origin 和仅视频权限。图片使用系统选择器，仅本地读取。此版没有 LiteRT 模型权重，无法实际识牌，不称为发行候选。后续接 Native LiteRT + 牌框检测时保留隔离权限。
