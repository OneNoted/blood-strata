import { strict as assert } from "node:assert"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"

const { instance } = await WebAssembly.instantiate(readFileSync("build/strata.wasm"))
const api = instance.exports
const imagePtr = api.blood_alloc(256, 8)
const tracePtr = api.blood_alloc(12288, 8)
const memory = api.memory.buffer
const image = Buffer.from(memory, imagePtr, 256)
const trace = Buffer.from(memory, tracePtr, 12288)

function record(serial) {
    const data = Buffer.alloc(16)
    data.writeUInt16LE(serial, 0)
    data[2] = 7
    data.writeUInt16LE(65535, 3)
    data.writeUInt16LE(4012, 5)
    for (let i = 0; i < 7; i++) data[7 + i] = 255 - data[i]
    data[14] = 83
    return data
}

function decode(samples) {
    const commands = []
    let tx = [], rx = [], bit = 0, mosi = 0, miso = 0
    assert.equal(samples[0], 9)
    for (let i = 1; i < samples.length; i++) {
        const s = samples[i], prior = samples[i - 1]
        assert.ok(s < 64)
        if (s & 48) {
            assert.equal(s & 15, 9)
            assert.equal(prior & 15, 9)
            commands.push(s === 25 ? "advance" : "cut")
        } else if ((s ^ prior) & 1) {
            assert.equal((s | prior) & 2, 0)
            if (s & 1) {
                assert.equal(bit, 0)
                commands.push({ tx: Buffer.from(tx), rx: Buffer.from(rx) })
                tx = []
                rx = []
            }
        } else if (s & 2) {
            assert.equal(s & 1, 0)
            assert.equal(prior, s ^ 2)
            mosi = (mosi << 1) | ((s >> 2) & 1)
            miso = (miso << 1) | ((s >> 3) & 1)
            if (++bit === 8) {
                tx.push(mosi)
                rx.push(miso)
                bit = mosi = miso = 0
            }
        }
    }
    assert.equal(samples.at(-1) & 1, 1)
    return commands
}

function verifyProtocol(samples, source, expected) {
    const commands = decode(samples)
    const transaction = (tx, rx = []) => {
        const next = commands.shift()
        assert.deepEqual(next.tx, Buffer.from(tx))
        assert.deepEqual(next.rx, Buffer.from([...Array(tx.length - rx.length).fill(255), ...rx]))
    }
    const read = bytes => transaction([3, 0, 0, 0, ...Array(bytes.length).fill(0)], bytes)
    const write = (tx, steps) => {
        transaction([6])
        transaction([5, 0], [2])
        transaction(tx)
        for (let i = 0; i < steps; i++) {
            transaction([5, 0], [1])
            assert.equal(commands.shift(), "advance")
        }
        transaction([5, 0], [0])
    }
    read(source)
    write([32, 0, 0, 0], 64)
    read(Buffer.alloc(64, 255))
    write([2, 0, 0, 0, ...expected.subarray(0, 15)], 15)
    read(expected.subarray(0, 15))
    write([2, 0, 0, 15, 0], 1)
    read(expected.subarray(0, 16))
    assert.equal(commands.length, 0)
}

function fromVcd(text) {
    const samples = []
    let state = 0
    for (const line of text.trim().split("\n")) {
        if (line.startsWith("#")) {
            const time = Number(line.slice(1))
            assert.equal(time % 5, 0)
            while (samples.length < time / 5) samples.push(state)
        } else if (/^[01][a-f]$/.test(line)) {
            const mask = 1 << (line.charCodeAt(1) - 97)
            state = line[0] === "1" ? state | mask : state & ~mask
        }
    }
    return Buffer.from(samples)
}

for (const recycle of [false, true]) {
    const original = recycle
        ? Buffer.from(readFileSync("examples/full.hex", "utf8").trim(), "hex")
        : Buffer.alloc(256, 255)
    const cost = recycle ? 80 : 16
    for (let budget = 0; budget <= cost; budget++) {
        original.copy(image)
        const result = api.spi_run(imagePtr, 256, tracePtr, 12288, 7, 65535, 4012, budget)
        assert.equal(result & 255, budget === cost ? 0 : 1)
        const count = result >>> 8
        const expected = Buffer.from(original)
        if (recycle) expected.fill(255, 0, Math.min(64, budget))
        record(recycle ? 16 : 0).copy(expected, 0, 0, Math.max(0, budget - cost + 16))
        assert.deepEqual(image, expected)
        original.copy(image)
        assert.equal(api.spi_verify(imagePtr, 256, tracePtr, count), 0)
        assert.deepEqual(image, expected)
        const samples = trace.subarray(0, count)
        if (budget === cost || budget === cost - 1) {
            const run = cmd => execFileSync("transfusion",
                ["run", "--", cmd, original.toString("hex"), "7", "65535", "4012", String(budget)],
                { stdio: ["ignore", "pipe", "pipe"] })
            assert.deepEqual(run("trace"), samples)
            assert.equal(run("spi").toString().trim(), expected.toString("hex"))
            if (budget === 80) {
                verifyProtocol(samples, original, expected)
                assert.deepEqual(fromVcd(run("vcd").toString()), samples)
            }
        }
        original.copy(image)
        trace[101] ^= 8
        assert.equal(api.spi_verify(imagePtr, 256, tracePtr, count), 102)
        assert.deepEqual(image, original)
    }
}
assert.equal(api.memory.buffer, memory)
console.log("98 SPI budgets and replays, native trace parity, protocol timing and VCD passed")
