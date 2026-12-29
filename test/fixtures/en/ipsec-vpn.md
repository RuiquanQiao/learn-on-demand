---
title: "Network-Layer Security: IPsec and Virtual Private Networks"
order: 70
status: written
updated: 2026-12-06
refs:
  - source: kurose-ross-8e
    loc: "Section 8.7, Network-Layer Security: IPsec and Virtual Private Networks"
questions:
  - date: 2026-12-06
    q: "What is a VPN, and how does it let me reach the campus network from home?"
    title: What a VPN does and how it reaches an internal network
    action: written
    kind: question
  - date: 2026-12-09
    q: "Why does the VPN need two IP headers? Isn't one address enough?"
    title: Why a tunnelled packet carries two IP headers
    action: revised
    kind: question
    follows: "What is a VPN, and how does it let me reach the campus network from home?"
    at: tunneling
---

## What a VPN is for {#vpn-goals}

Many networks are open only from the inside. A university library accepts requests only from campus addresses, and a company's code repository can be reached only from the office. Such a network is called a **private network**: the organization controls its addresses, services and access rules, and outside hosts cannot reach it directly.

The people who need it are not always inside. Students write essays at home, and employees travel. Leasing a private line to every place is expensive. A **virtual private network** (VPN) uses the public Internet instead, and protects the data so that the result is as good as a private line. It has to do three things:

1. **Reach**: packets from a host outside must enter the campus network and look as if they came from inside.
2. **Confidentiality**: no router or provider on the way can read them.
3. **Trust**: the campus network can confirm that a packet comes from a legitimate member and has not been changed or replayed.

**Tunnelling** solves the first; encryption and authentication solve the other two.

## Tunnelling: one packet wrapped inside another {#tunneling}

Suppose you connect to the university VPN from home. Your computer receives an extra **internal address** (10.8.0.23 in the figure) and keeps the public address of your home connection (203.0.113.5).

To reach the library server at 10.1.2.3, your computer first builds an ordinary IP datagram from 10.8.0.23 to 10.1.2.3. It cannot be sent as it is: addresses beginning with 10 are private, and routers on the public Internet do not know where to deliver them.

The VPN software therefore encrypts the whole datagram and places it, as data, inside a new one. The new datagram goes from your public address to the public address of the campus **VPN gateway**, 198.51.100.1. Routers on the way look only at this outer header. The gateway removes the outer header, decrypts the content, and forwards the original datagram inside the campus network.

Carrying a complete packet of one protocol as the payload of another is called **tunnelling**. Both headers are needed because they answer different questions: the outer one says how to reach the gateway, and the inner one says which host behind the gateway is meant.

<figure class="lod-figure">
<svg viewBox="0 0 680 190" role="img" aria-label="Structure of a datagram in IPsec tunnel mode: outer IP header, ESP header, encrypted original datagram with ESP trailer, ESP authentication field" style="width:100%;height:auto;font-size:13px">
  <g fill="none" stroke="currentColor" stroke-width="1.2">
    <rect x="10" y="40" width="130" height="64" rx="3"/>
    <rect x="140" y="40" width="80" height="64" rx="3"/>
    <rect x="220" y="40" width="330" height="64" rx="3" stroke-dasharray="5 3"/>
    <rect x="550" y="40" width="60" height="64" rx="3"/>
    <rect x="610" y="40" width="60" height="64" rx="3"/>
    <rect x="232" y="52" width="120" height="40" rx="2"/>
    <rect x="352" y="52" width="80" height="40" rx="2"/>
    <rect x="432" y="52" width="106" height="40" rx="2"/>
  </g>
  <g fill="currentColor" text-anchor="middle">
    <text x="75" y="62">Outer IP header</text>
    <text x="75" y="80" font-size="11" opacity="0.75">203.0.113.5 →</text>
    <text x="75" y="94" font-size="11" opacity="0.75">198.51.100.1</text>
    <text x="180" y="68">ESP header</text>
    <text x="180" y="86" font-size="11" opacity="0.75">SPI, seq. no.</text>
    <text x="292" y="68">Inner IP header</text>
    <text x="292" y="84" font-size="11" opacity="0.75">10.8.0.23 → 10.1.2.3</text>
    <text x="392" y="77">TCP header</text>
    <text x="485" y="77">Data</text>
    <text x="580" y="68">ESP</text>
    <text x="580" y="86">trailer</text>
    <text x="640" y="68">ESP</text>
    <text x="640" y="86">auth</text>
    <text x="385" y="128" font-size="12">Dashed frame: the original datagram, encrypted together with the ESP trailer</text>
    <text x="340" y="24" font-size="12">Routers on the public Internet see only the outer IP header</text>
    <text x="375" y="172" font-size="12">Authenticated: from the ESP header to the ESP trailer</text>
  </g>
  <path d="M140 150 H610 M140 145 V155 M610 145 V155" fill="none" stroke="currentColor" opacity="0.6"/>
</svg>
<figcaption>Figure 8.7-1. A datagram in IPsec tunnel mode with ESP. All addresses are reserved for documentation or private use.</figcaption>
</figure>

Compare it with a letter to an office on campus. The post office knows only the address of the main gate, so you put the letter for the office inside an outer envelope addressed to the gatehouse. The gatehouse opens the outer envelope and passes the inner one on.

The comparison fails in two places. An envelope only hides its content, while a VPN **encrypts** the inner datagram. And a gatekeeper cannot tell a forged letter, while the VPN gateway **authenticates** every packet and drops those that were forged or changed.

## IPsec: security at the network layer {#ipsec-overview}

Tunnelling solves only the first task. **IPsec** (IP security) is a set of protocols at the network layer that protects the datagram itself. It is therefore transparent to the layers above: TCP, UDP and ICMP traffic is protected without changing any application.

IPsec offers two protocols. The **Authentication Header** (AH) provides source authentication and data integrity but no confidentiality. The **Encapsulating Security Payload** (ESP) provides all three. Confidentiality is essential for a VPN, so ESP is used almost everywhere.

| | AH | ESP |
| --- | --- | --- |
| Source authentication | Yes | Yes |
| Data integrity | Yes | Yes |
| Confidentiality | No | Yes |

::: tip Interview note
AH and ESP both authenticate; only ESP also encrypts. The keys for both are usually negotiated by the Internet Key Exchange protocol (IKE), which relies on [public-key cryptography](/computer-networks/security/cryptography).
:::
