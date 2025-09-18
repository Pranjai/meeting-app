import { useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";

export const useSocket = (serverUrl: string) => {
    const socketRef = useRef<Socket | null>(null);

    useEffect(() => {
        socketRef.current = io(serverUrl, {
            transports: ['websocket', 'polling'],
        });

        socketRef.current.on('connect', () => {
            console.log("Connected to signalling server");
        })

        socketRef.current.on('disconnect', () => {
            console.log("Disconnected from signalling server");
        });

        return () => {
            if(socketRef.current) {
                socketRef.current.disconnect();
            }
        }
    }, [serverUrl]);

    return socketRef.current;
}
