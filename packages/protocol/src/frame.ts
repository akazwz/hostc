import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";

import { MAX_PACKET_BYTES, MAX_PACKET_FRAMES } from "./constants.ts";
import { type Frame, PacketSchema, type FrameSchema, type Reset_Code } from "./gen/hostc/v7/frame_pb.js";

/**
 * The messages are described in proto/hostc/v7/frame.proto, which is all there is to know about the wire. Here
 * they become bytes and back, with the checks a schema can't express.
 */
export { type Close, EndSchema, type Frame, type Head, type Open, OpenSchema } from "./gen/hostc/v7/frame_pb.js";
export { Reset_Code as ResetCode } from "./gen/hostc/v7/frame_pb.js";

export const MAX_STREAM_ID = 0xffff_ffff;

/** What a frame says, for example `{ case: "data", value: bytes }`. */
export type FrameKind = NonNullable<MessageInitShape<typeof FrameSchema>["kind"]>;

export class ProtocolError extends Error {
	override name = "ProtocolError";
}

export type NewFrame = { streamId: number; kind: FrameKind };

/** A packet with these frames. */
export function encodeFrames(frames: NewFrame[]): Uint8Array<ArrayBuffer> {
	for (const { streamId } of frames) {
		if (!Number.isInteger(streamId) || streamId < 1 || streamId > MAX_STREAM_ID) {
			throw new ProtocolError(`invalid stream id ${streamId}`);
		}
	}
	return toBinary(PacketSchema, create(PacketSchema, { frames }));
}

/** A packet with one frame. */
export function encodeFrame(streamId: number, kind: FrameKind): Uint8Array<ArrayBuffer> {
	return encodeFrames([{ streamId, kind }]);
}

/**
 * The frames of a packet. `data` and `binary` are views of `bytes`, not copies. The status of a `head` is not checked: a bad one fails its
 * stream and not the connection, see `isValidStatus`.
 */
export function decodeFrames(bytes: Uint8Array): Frame[] {
	if (bytes.byteLength > MAX_PACKET_BYTES) {
		throw new ProtocolError("packet too large");
	}
	let frames: Frame[];
	try {
		({ frames } = fromBinary(PacketSchema, bytes, { readUnknownFields: false }));
	} catch (error) {
		throw new ProtocolError("malformed packet", { cause: error });
	}
	if (frames.length > MAX_PACKET_FRAMES) {
		throw new ProtocolError("too many frames in a packet");
	}
	frames.forEach(check);
	return frames;
}

function check(frame: Frame): void {
	if (frame.streamId === 0) {
		throw new ProtocolError("stream id 0 is reserved");
	}
	const { kind } = frame;
	if (kind.case === "open" && (!kind.value.method || !kind.value.path.startsWith("/"))) {
		throw new ProtocolError("invalid open");
	}
	if (kind.case === "data" && kind.value.byteLength === 0) {
		throw new ProtocolError("empty data");
	}
	if (kind.case === "window" && kind.value.bytes === 0) {
		throw new ProtocolError("empty window");
	}
}

export function resetKind(code: Reset_Code, reason: string): FrameKind {
	return { case: "reset", value: { code, reason } };
}

export function isValidStatus(status: number): boolean {
	return status >= 100 && status <= 599;
}
