import { createServer } from "http";
import Colyseus from "colyseus";
const { Server } = Colyseus;
import { ROOM_NAME } from "@neon/shared";
import { ArenaRoom } from "./rooms/ArenaRoom.js";

const port = Number(process.env.PORT ?? 2567);

const gameServer = new Server({ server: createServer() });
gameServer.define(ROOM_NAME, ArenaRoom);
gameServer.listen(port);

console.log(`[neon-arena] server escuchando en ws://localhost:${port}`);
