# Android 版本升级设计（用户 12/26 明确提出）
- Github 发布仓库：Phoenix1996/hongzhong-coach；APK 构建和发布分离。标准 GitHub Actions 免费公开仓库，用手动 workflow_dispatch 构建 debug 测试件；不自动发布、不包含 AGPL 识别模型权重。
- 稳定版 GitHub Releases 版本号 vMAJOR.MINOR.PATCH，Android versionCode 必须单调增加。安装包名称 hongzhong-coach-vX.Y.Z-arm64-v8a.apk，GitHub assets.digest 必须提供 SHA256，包大小有界。
- App 只允许选定公开仓库的 releases/latest API 及 GitHub 官方 release asset HTTPS 下载地址，启动时可选每日检查或手动检查；相机、牌面、截图均保持完全离线，不对外传输。WebView 仍阻止联网，更新由原生代码单独处理。若仓库仍为私有，不把 Token 写进 APK 或要求用户发到聊天。
- 下载安装前核对摘要、APK packageName 及签名证书等于当前安装包、versionCode 更大。用户点确认后交给系统安装器，绝不静默安装、降级、绕过系统权限。失败保留旧应用。
- Debug APK 只是阶段验证件；跨构建升级需要持久、同一专用签名密钥。正式签名密钥和密码不写 Git、不输出日志、不公开发布；配置持久签名/首次正式发布前需明确决定，不把一次性 GitHub Actions debug 签名当成可更新的发行版。


已实现 PublicUpdater 原生 API 查询、每日启动检查开关、明确下载确认、SHA256/包名/签名/versionCode核验、系统安装器及权限跳转。Debug 签名不能保证跨CI升级，正式/长期内测必须固定同一个专用密钥。首次公开 Actions 编译成功，不上传 artifact（防止计费存储）。