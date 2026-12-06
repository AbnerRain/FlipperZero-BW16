# Flipper Zero BW16

BW16 固件与 Flipper 应用发布仓库，不发布固件或 Flipper 应用源码。

[在线烧录](https://abnerrain.github.io/FlipperZero-BW16/) · [下载固件](https://github.com/AbnerRain/FlipperZero-BW16/releases/tag/v2026.12.06-binary)

版本：BW16 1.0.11；Shrike 1.6.7（API 87.1）；网页 2026-12-06.7。

## 安装

1. 用 USB 数据线连接 BW16，关闭占用串口的程序。
2. 使用桌面 Chrome / Edge 打开[烧录网站](https://abnerrain.github.io/FlipperZero-BW16/)，等待固件检查通过。
3. 点击「连接串口」，选择 BW16 对应的串口。
4. 按住 BURN，短按 RST，松开两个按键。
5. 勾选确认项，点击「开始烧录」。开始后不要再按 BURN / RST。
6. 等待「写入及设备校验通过」，按 RST 启动。期间不要断电或关闭网页。
7. 将 `Shrike.fap` 放入 Flipper SD 卡 `apps/Shrike.fap`，在应用程序中启动。

网站自带固件，换电脑无需安装 Arduino。串口列表为空时检查数据线和 USB 串口驱动。

## 接线

接线前断开供电。

| BW16 | Flipper |
|---|---|
| 5V / VIN | 引脚 1（5V） |
| GND | 引脚 8 |
| TX1（PB1） | 引脚 14（RX） |
| RX1（PB2） | 引脚 13（TX） |

串口为 115200 8N1。外部供电时共地，并断开 Flipper 引脚 1；不要将两路 5V 直接并接。

## 文件

`bw16_firmware.bin` 为 BW16 主固件，`Shrike.fap` 为 Flipper 应用；`firmware/` 为配套镜像，`web-flasher/` 为在线烧录网页及镜像。`SHA256SUMS.txt` 可校验固件。

用户已确认本次网页烧录成功；不代表所有无线功能都已逐项验收。
