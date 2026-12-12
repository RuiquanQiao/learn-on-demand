---
q: "隧道模式下外层 IP 首部与内层 IP 首部分别由谁填写？抓包看到的 ESP 载荷为什么无法解读？示例抓包文件 capture-ipsec-tunnel-mode-esp-sa-0x0000c0ffee-from-campus-gateway-to-laptop.pcapng"
date: 2026-12-06
title: 隧道模式下两层 IP 首部的来源与 ESP 载荷不可读的原因
---

## 结论：两层首部各由一端填写，载荷经过加密 {#tunnel-capture-answer}

内层 IP 首部由发出原始数据报的主机填写，外层 IP 首部由隧道入口的 VPN 网关填写。抓包看到的 ESP 载荷无法解读，是因为网关在封装时用安全关联中约定的密钥对整个原始数据报做了加密。

### 内层首部：由源主机填写 {#inner-header}

源主机按平常的方式发出数据报，并不知道它随后会被装进隧道。隧道封装的细节见 [IPsec 一节](/computer-networks/security/ipsec-vpn#ipsec-overview)。

#### 地址的取值 {#inner-address}

内层首部的源地址与目的地址都是内部网络中的地址。

##### 示例中的取值 {#inner-address-example}

示例抓包中，内层源地址为 10.0.0.8，目的地址为 10.0.1.20。

### 外层首部：由隧道入口填写 {#outer-header}

外层首部的源地址与目的地址是两端网关的公网地址，途经的路由器只按外层首部转发。

## 为什么需要分别学习这两部分 {#tunnel-capture-why-parts}

首部由谁填写属于网络层的封装问题，载荷为什么不可读属于密码学问题。两者分别在两节中讲解，本页把它们合在一起回答这个提问。
