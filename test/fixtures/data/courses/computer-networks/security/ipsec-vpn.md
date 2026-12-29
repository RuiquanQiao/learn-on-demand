---
title: 网络层安全：IPsec 和虚拟专用网
order: 70
status: written
updated: 2026-12-06
refs:
  - source: kurose-ross-8e
    loc: "第 8.7 节 Network-Layer Security: IPsec and Virtual Private Networks"
  - source: rfc-4301
    loc: "https://datatracker.ietf.org/doc/html/rfc4301#section-4.4.2"
questions:
  - date: 2026-12-06
    q: "VPN 是什么，它是怎么让我在校外访问学校内网的？（搭建本工具时的示例问题）"
    title: VPN 的作用与校外访问内网的原理
    action: 补写
  - date: 2026-12-09
    q: "VPN 是什么，它是怎么让我在校外访问学校内网的？（搭建本工具时的示例问题）"
    action: 修订
  - date: 2026-12-10
    q: "为用满额度，批量补写本课尚未编写的节"
    action: 修订
    kind: bulk
  - date: 2026-12-06
    q: "隧道模式下外层 IP 首部与内层 IP 首部分别由谁填写？抓包看到的 ESP 载荷为什么无法解读？示例抓包文件 capture-ipsec-tunnel-mode-esp-sa-0x0000c0ffee-from-campus-gateway-to-laptop.pcapng"
    action: 修订
    kind: question
    step: 2
    at: ipsec-overview
  - date: 2026-12-11
    q: "这里写外层首部由源主机填写，不对吧？源主机并不知道网关的存在，应当由网关填写。"
    title: 隧道模式外层首部的填写者
    action: 修订
    kind: question
    follows: "隧道模式下外层 IP 首部与内层 IP 首部分别由谁填写？抓包看到的 ESP 载荷为什么无法解读？示例抓包文件 capture-ipsec-tunnel-mode-esp-sa-0x0000c0ffee-from-campus-gateway-to-laptop.pcapng"
    correction: true
    at: ipsec-overview
---

## 虚拟专用网要解决的问题 {#vpn-goals}

许多机构的网络资源只对“内部”开放。例如，学校图书馆的论文数据库只接受来自校园网地址的访问，公司的代码仓库和内部系统只在办公网内可达。这样的网络称为**专用网络**（private network）：它的地址、服务和访问规则都由机构自己管理，外部主机无法直接访问。

问题在于，机构成员并不总在内部：学生在家里写论文，员工出差在酒店办公，分公司在另一座城市。早期的做法是租用专线把各地连起来，但专线昂贵。**虚拟专用网**（Virtual Private Network，VPN）的思路是：不铺设新的线路，而是直接借用公共因特网传输数据，同时通过加密和鉴别，使这些数据在效果上如同走在一条只属于本机构的专线上。“虚拟”指线路是借来的，“专用”指效果是独占的。

要做到这一点，VPN 需要解决三件事：

1. **到达**：位于校外的主机发出的分组，要能被送进校园网，并且在校园网的服务器看来，它就像来自校内。
2. **保密**：分组在公共因特网上经过的每一台路由器、每一个运营商，都不能读到其中的内容。
3. **可信**：校园网要能确认分组确实来自合法成员，并且途中没有被篡改或重放。

第一件事由**隧道**（tunneling）解决，后两件事由加密与鉴别解决。本节先讲隧道，再讲因特网上最经典的一种网络层安全协议 IPsec 如何完成加密与鉴别。

## 隧道：把一个分组装进另一个分组 {#tunneling}

设想你在家中连接学校的 VPN。连接建立后，你的电脑会额外获得一个**校园网内部地址**（下图中的 10.8.0.23），此外它仍然保有家中宽带分配的公网地址（203.0.113.5）。

当你访问图书馆服务器（内部地址 10.1.2.3）时，电脑先按正常方式构造一个 IP 数据报，源地址是内部地址 10.8.0.23，目的地址是 10.1.2.3。这个数据报无法直接发出：10.x.x.x 属于私有地址，公共因特网上的路由器不知道如何把分组送往这个地址（私有地址见[第 4.3 节](/computer-networks/network-layer-data-plane/internet-protocol)）。

于是，VPN 软件把整个数据报加密，作为“数据”装进一个新的 IP 数据报。新数据报的源地址是家中的公网地址，目的地址是学校 **VPN 网关**（VPN gateway）的公网地址 198.51.100.1。公共因特网只看外层地址，把它正常送到网关；网关拆开外层、解密，取出原始数据报，再把它投递到校园网内部。图书馆服务器收到的是一个源地址为 10.8.0.23 的普通数据报，因此认为访问来自校内。服务器的应答沿相反方向经网关封装后送回你的电脑。

这种“把一个协议的完整分组作为另一个协议的载荷来传输”的做法就是**隧道**。外层数据报在公共因特网上的整段路程，就像一条从你家通到学校的隧道。

<figure class="lod-figure">
<svg viewBox="0 0 680 210" role="img" aria-label="IPsec 隧道模式下数据报的结构：外层 IP 首部、ESP 首部、加密的原始数据报和 ESP 尾部、ESP 鉴别字段" style="width:100%;height:auto;font-size:13px">
  <g fill="none" stroke="currentColor" stroke-width="1.2">
    <rect x="10" y="40" width="130" height="64" rx="3"/>
    <rect x="140" y="40" width="80" height="64" rx="3"/>
    <rect x="220" y="40" width="330" height="64" rx="3" stroke-dasharray="5 3"/>
    <rect x="550" y="40" width="60" height="64" rx="3"/>
    <rect x="610" y="40" width="60" height="64" rx="3"/>
    <rect x="232" y="52" width="110" height="40" rx="2"/>
    <rect x="342" y="52" width="80" height="40" rx="2"/>
    <rect x="422" y="52" width="116" height="40" rx="2"/>
  </g>
  <g fill="currentColor" text-anchor="middle">
    <text x="75" y="66">外层 IP 首部</text>
    <text x="75" y="86" font-size="11" opacity="0.75">203.0.113.5 →</text>
    <text x="75" y="99" font-size="11" opacity="0.75">198.51.100.1</text>
    <text x="180" y="70">ESP 首部</text>
    <text x="180" y="88" font-size="11" opacity="0.75">SPI、序号</text>
    <text x="287" y="68">内层 IP 首部</text>
    <text x="287" y="84" font-size="11" opacity="0.75">10.8.0.23 → 10.1.2.3</text>
    <text x="382" y="77">TCP 首部</text>
    <text x="480" y="77">应用数据</text>
    <text x="580" y="70">ESP</text>
    <text x="580" y="88">尾部</text>
    <text x="640" y="70">ESP</text>
    <text x="640" y="88">鉴别</text>
    <text x="385" y="128" font-size="12">虚线框内：原始数据报和 ESP 尾部，整体加密</text>
    <text x="340" y="24" font-size="12">公共因特网上的路由器只能看到外层 IP 首部</text>
  </g>
  <g fill="none" stroke="currentColor" stroke-width="1" opacity="0.6">
    <path d="M140 150 H610"/>
    <path d="M140 145 V155 M610 145 V155"/>
  </g>
  <text x="375" y="172" fill="currentColor" text-anchor="middle" font-size="12">鉴别范围：从 ESP 首部到 ESP 尾部，任何改动都会被网关发现</text>
</svg>
<figcaption>图 8.7-1　IPsec 隧道模式（ESP 协议）下的数据报。地址均为文档示例地址。</figcaption>
</figure>

可以用寄信来类比隧道。你要把一封信送到校内某个办公室，但邮局只认识学校大门的地址。于是你把写着“校内某办公室”的内层信封装进一个外层信封，外层写“某大学门卫室”。邮局只看外层，把它送到门卫室；门卫拆掉外层，把内层信封投进校内的收发系统。

这个类比在两处不成立。第一，真实信封只是遮住内容，而 VPN 对内层数据报做的是**加密**：即使有人拆开外层，看到的也只是一串无法解读的数据。第二，门卫无法分辨一封信是不是有人伪造的，而 VPN 网关会对每个分组做**鉴别**（见下文），伪造或被改动过的分组会被直接丢弃。

下面的演示展示了同一次访问在三个位置被观察时，观察者能看到什么：

<Demo src="/demos/computer-networks-vpn-tunnel.html" title="演示：开启 VPN 前后，路途中的观察者能看到什么" :height="470" />

## IPsec：在网络层提供安全 {#ipsec-overview}

隧道本身只解决“到达”，保密和可信需要安全协议。**IPsec**（IP security）是一组在**网络层**工作的安全协议，它保护的是 IP 数据报本身。这带来一个重要性质：IPsec 对上层透明。无论数据报里装的是 TCP、UDP 还是 ICMP，无论上面运行的是浏览器、邮件客户端还是数据库客户端，都会被同样保护，应用程序无需做任何修改。这一点与[第 8.6 节](/computer-networks/security/tls)的 TLS 不同，TLS 位于运输层之上，只保护明确使用它的那条 TCP 连接。

IPsec 提供两种协议：

- **鉴别首部协议**（Authentication Header，AH）：提供源鉴别和数据完整性，但**不提供机密性**，即不加密。
- **封装安全性载荷协议**（Encapsulating Security Payload，ESP）：同时提供源鉴别、数据完整性和机密性。

由于机密性对 VPN 至关重要，实际中几乎总是使用 ESP，AH 很少使用。

IPsec 还有两种工作模式。在**隧道模式**（tunnel mode）下，整个原始数据报（包括其 IP 首部）被加密封装进新的数据报，上图即是这种模式，VPN 网关之间、远程用户与网关之间都使用它。在**运输模式**（transport mode）下，只有原始数据报的载荷受到保护，原 IP 首部保留不变，用于两台主机之间的端到端保护。

## 安全关联与 IPsec 数据报的处理 {#sa-datagram}

在发送受保护的数据报之前，通信双方必须先就“用什么算法、什么密钥”达成一致，这个约定称为**安全关联**（Security Association，SA）。SA 是**单向**的：你的电脑到网关是一个 SA，网关到你的电脑是另一个 SA。每个 SA 由一个称为**安全参数索引**（Security Parameter Index，SPI）的 32 比特标识符区分，发送方会把 SPI 写进每个 ESP 首部，接收方据此查出应当用哪个密钥解密和校验。

以你的电脑向网关发送一个数据报为例，发送方的处理步骤是：

1. 在原始数据报后面附加 **ESP 尾部**（含填充字段和“下一个首部”字段，后者记录载荷的类型，本例中为一个完整的 IP 数据报）。
2. 用 SA 规定的算法和密钥，对“原始数据报 + ESP 尾部”整体加密。
3. 在加密结果前面加上 **ESP 首部**（含 SPI 和序号）。
4. 对“ESP 首部 + 加密部分 + ESP 尾部”计算报文鉴别码（MAC，见[第 8.3 节](/computer-networks/security/integrity-signatures)），作为 **ESP 鉴别字段**附在最后。
5. 加上新的外层 IP 首部，其协议字段值为 50，表示载荷是 ESP。

网关收到后按相反顺序处理：先根据 SPI 找到对应的 SA，校验 MAC，校验失败则丢弃，从而保证分组来自持有密钥的一方且未被篡改；再检查序号，拒绝已经收到过的序号，以防止攻击者截获后**重放**（replay）旧的分组；最后解密，取出原始数据报转发进内网。

双方的密钥从哪里来？手工给每台设备配置密钥只适合很小的网络。实际中由**因特网密钥交换协议**（Internet Key Exchange，IKE）自动完成：双方先用证书或预共享密钥相互鉴别，再协商算法并生成 SA 所需的密钥。其中用到的公钥密码学原理见[第 8.2 节](/computer-networks/security/cryptography)。

## 实际使用中的 VPN {#vpn-in-practice}

IPsec 是网络层 VPN 的经典方案，但并非唯一方案。不少机构的远程接入 VPN 基于 TLS 构建，即在[第 8.6 节](/computer-networks/security/tls)的 TLS 连接之上传输隧道流量，好处是只需开放一个与 HTTPS 相同的端口，更容易穿越酒店、机场等场所的防火墙。WireGuard 则是一种较新的 VPN 协议，基于 UDP、设计精简。它们的核心思想与本节相同：**隧道封装 + 加密 + 鉴别**，区别在于在哪一层封装、如何协商密钥。

另有两个常见概念值得区分：

- **分离隧道**（split tunneling）：只有发往校园网的流量走隧道，访问其他网站的流量仍从家中宽带直接发出；与之相对的是全部流量都经隧道转发。前者节省学校网关的带宽，后者便于机构统一审查和保护全部流量。
- **商业 VPN 服务**：技术相同，只是隧道的另一端不是你所属机构的网关，而是服务商的服务器。你访问的网站看到的是服务商服务器的地址；你的流量对宽带运营商不可见，但对 VPN 服务商可见。因此，商业 VPN 并没有消除“谁能看到我的流量”这个问题，而是把信任从宽带运营商转移给了 VPN 服务商。

::: tip 面试提示
- **VPN 和代理的区别**：代理通常工作在应用层，只转发配置了代理的那些应用的流量；VPN 工作在网络层（或在其下层建立虚拟网卡），本机所有应用的 IP 流量都可以经隧道转发，对应用透明。
- **AH 和 ESP 的区别**：AH 只提供鉴别和完整性；ESP 还提供加密，VPN 几乎都用 ESP。
- **隧道模式和运输模式的区别**：隧道模式加密整个原始数据报并加新 IP 首部，用于网关场景；运输模式只保护载荷，用于主机之间。
- **IPsec 如何防止重放**：ESP 首部中的序号，接收方拒绝重复的序号。
:::

![示例实物照片：一台路由器](/images/computer-networks-router.jpg "示例图片，由测试脚本生成，仅用于测试")

ESP 首部的手推草稿如下。

<Scan src="/scans/computer-networks-ipsec-vpn-2026-12-07-1.jpg" title="ESP 首部字段的手推草稿" date="2026-12-07" />

<Scan src="/scans/computer-networks-ipsec-vpn-2026-12-07-2.jpg" title="这是一段刻意写得非常长的手稿说明，用来检查缩略图按钮与查看器顶栏在窄屏时不会超出容器：IPsecSecurityAssociationDatabaseSequenceNumberAntiReplayWindow" date="2026-12-07" />

| 层 | 位置 | 管哪里 |
| --- | --- | --- |
| 用户设置 | `%USERPROFILE%\.claude\settings.json` | 本机所有项目 |
| 托管设置 | 由组织统一下发（`managed-settings.json` 等） | 组织内所有人 |

ESP 加在每个分组上的开销占比为 $\frac{h}{n+h}$，分组越短，占比越高：

$$\text{开销占比} = \frac{h}{n+h}$$
