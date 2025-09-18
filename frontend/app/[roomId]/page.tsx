'use client'

import React, { useCallback, useEffect, useRef, useState } from "react"
import { useSocket } from "../hooks/useSocket";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Check, Copy, Mic, PhoneOff, Users, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL || "";

export default function meet() {
    const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null)
    const selfVideoRef = useRef<HTMLVideoElement>(null);
    const [remoteStreams, setRemoteStreams] = useState<Map<string, MediaStream>>(new Map());
    const [copied, setCopied] = useState(false);
    const params = useParams();
    const roomId = params?.roomId;

    interface User {
        id: string,
        name: string,
    }

    interface PeerConnection {
        peerConnection: RTCPeerConnection,
        user: User,
    }
    
    const socket = useSocket(SERVER_URL);
    const peersRef = useRef<Map<string, PeerConnection>>(new Map())
    const ICE_SERVERS = {
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
        ]
    }
    const [users, setUsers] = useState<User[]>([]);

    async function getStream() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: {
                    width: 640,
                    height: 480,
                },
            });
            setMediaStream(stream);
            console.log("Opened a new stream");
        } catch(e) {
            console.log(e);
        }
    }

    const createPeerConnection = useCallback((userId: string, user: User) => {
        const peerConnection = new RTCPeerConnection(ICE_SERVERS);
        
        if(mediaStream) {
            mediaStream.getTracks().forEach(track => {
                peerConnection.addTrack(track, mediaStream);
            })
        }

        peerConnection.ontrack = (event) => {
            // console.log("track");
            const [remoteStream] = event.streams;
            setRemoteStreams(prev => new Map(prev).set(userId, remoteStream));
        }

        peerConnection.onicecandidate = (event) => {
            if(event.candidate && socket) {
                socket.emit('ice-candidate', {
                    candidate: event.candidate,
                    receiverId: userId,
                    roomId,
                })
            }
        }

        peerConnection.onconnectionstatechange = () => {
            if(peerConnection.connectionState === 'disconnected' || peerConnection.connectionState === 'failed') {
                peersRef.current.delete(userId);
                setRemoteStreams(prev => {
                    const newMap = new Map(prev);
                    newMap.delete(userId);
                    return newMap;
                });
            }
        }

        const peerData: PeerConnection = { peerConnection, user };
        peersRef.current.set(userId, peerData);

        return peerConnection;
    }, [mediaStream, socket, roomId]);

    const createOffer = useCallback(async (userId: string, user: User) => {
        try {
            const peerConnection = createPeerConnection(userId,  user);
            const offer = await peerConnection.createOffer();
            await peerConnection.setLocalDescription(offer);

            if(socket) {
                socket.emit('offer', {
                    offer,
                    receiverId: userId,
                    roomId,
                })
            }
        } catch(e) {
            console.log(e);
        }
    }, [createPeerConnection, socket, roomId]);

    const handleOffer = useCallback(async (data: {
        offer: RTCSessionDescriptionInit,
        senderId: string,
        roomId: string
    }) => {
        console.log(`Received offer from ${data.senderId}`)
        try {
            const sender = users.find(user => user.id === data.senderId);
            if(!sender)
                return

            const peerConnection = createPeerConnection(data.senderId, sender);
            
            if (peerConnection.signalingState !== 'stable' && peerConnection.signalingState !== 'have-local-offer') {
                console.error(`Cannot set remote offer, signaling state: ${peerConnection.signalingState}`);
                return;
            }
            
            await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));

            const answer = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answer);

            if(socket) {
                console.log("Sending answer")
                socket.emit('answer', {
                    answer,
                    senderId: data.senderId,
                    roomId: data.roomId,
                })
            }
        } catch(e) {
            console.log(e);
        }
    }, [createPeerConnection, socket, users]);

    const handleAnswer = useCallback(async (data: {
        answer: RTCSessionDescriptionInit,
        answererId: string,
        roomId: string,
    }) => {
        console.log(`Received answer from ${data.answererId}`)
        try {
            const peer = peersRef.current.get(data.answererId);
            if(peer) {
                if(peer.peerConnection.signalingState !== 'have-local-offer') {
                    console.log(`Cannot set remote answer, signaling state: ${peer.peerConnection.signalingState}`);
                    return;
                }
                await peer.peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
            }
        } catch(e) {
            console.log(e);
        }
    }, [])

    const handleIceCandidate = useCallback(async (data: {
        candidate: RTCIceCandidate,
        senderId: string,
        roomId: string
    }) => {
        try {
            const peer = peersRef.current.get(data.senderId);
            if(peer) {
                await peer.peerConnection.addIceCandidate(data.candidate);
            }
        } catch(e) {
            console.log(e);
        }
    }, [])

    const joinRoom = useCallback(() => {
        getStream();
        if(socket) {
            console.log(roomId);
            socket.emit('join-room', {
                roomId,
                userName: "test",
            })
        }
    }, [socket, roomId]);

    const leaveRoom = useCallback(() => {
        if(socket) {
            socket.emit('leave-room', roomId);
        }

        peersRef.current.forEach(({ peerConnection }) => {
            peerConnection.close();
        })
        peersRef.current.clear();

        // if(mediaStream !== null) {
        //     mediaStream.getTracks().forEach(track => {
        //         console.log("Closing Stream")
        //         track.stop();
        //     })
        // }
        
        if(mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach(track => {
                track.stop();
            })
        }

        setMediaStream(null);
        setRemoteStreams(new Map());
        setUsers([]);
    }, [socket, roomId, mediaStream]);

    useEffect(() => {
        if(!socket)
            return
        
        socket.on('existing-users', (existingUsers: User[]) => {
            console.log(existingUsers);
            setUsers(existingUsers);
            existingUsers.forEach(user => {
                createOffer(user.id, user);
            })
            console.log(existingUsers);
        })

        socket.on('user-joined', (user: User) => {
            setUsers(prev => [...prev, user]);
        })

        socket.on('user-left', (userId: string) => {
            setUsers(prev => prev.filter(user => user.id !== userId));

            const peer = peersRef.current.get(userId);
            if(peer) {
                peer.peerConnection.close();
                peersRef.current.delete(userId);
            }
            setRemoteStreams(prev => {
                const newMap = new Map(prev);
                newMap.delete(userId);
                return newMap;
            })
        })

        socket.on('offer', handleOffer);
        socket.on('answer', handleAnswer);
        socket.on('ice-candidate', handleIceCandidate);

        return () => {
            socket.off('offer', handleOffer);
            socket.off('answer', handleAnswer);
            socket.off('ice-candidate', handleIceCandidate);
        }
    }, [socket, createOffer, handleOffer, handleAnswer, handleIceCandidate]);

    useEffect(() => {
        if(selfVideoRef.current) {
            selfVideoRef.current.srcObject = mediaStream;
        }
        mediaStreamRef.current = mediaStream;
    }, [mediaStream]);

    useEffect(() => {
        console.log("Mounted");
        joinRoom();

        return () => {
            console.log("Unmounted");
            leaveRoom();
        }
    }, [socket])

    // useEffect(() => {
    //     getStream();
    // }, [])

    const copyRoomId = async () => {
        if(roomId) {
            await navigator.clipboard.writeText(roomId as string);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    }
  
    interface VideoPlayerProps {
        stream: MediaStream
    }

    const VideoPlayer: React.FC<VideoPlayerProps> = ({ stream }) => {
        const videoRef = useRef<HTMLVideoElement>(null);
        
        useEffect(() => {
            if(videoRef.current) {
                videoRef.current.srcObject = stream;
            }
        }, [stream])

        return(
            <Card className="overflow-hidden bg-gray-900 boreder-gray-700">
                <video 
                    ref={videoRef}
                    autoPlay
                    playsInline
                    controls={false}
                    className="w-full h-full object-cover aspect video"
                />
            </Card>
        )
    }

    return (
        <div className="min-h-screen bg-gray-950 text-white">
            <div className="bg-gray-900 border-b border-gray-800 p-4">
                <div className=" max-w-7xl mx-auto flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2">
                            <Video className="h-6 w-6 text-blue-400" />
                            <h1 className="text-xl font-semibold">Meet App</h1>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-sm text-gray-400">Room ID:</span>
                            <Badge variant="secondary" className="font-mono bg-gray-800 text-gray-200">
                                {roomId}
                            </Badge>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={copyRoomId}
                                className="h-8 w-8 p-0 text-gray-400 hover:text-amber-950"
                            >
                                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                            </Button>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-gray-400" />
                        <span className="text-sm text-gray-400">
                            {users.length + 1} participant{users.length === 0 ? "" : "s"}
                        </span>
                    </div>
                </div>
            </div>
            
            <div className="flex-1 p-4">
                <div className="max-w-7xl mx-auto">
                    <div
                        className={`grid gap-4 ${
                            remoteStreams.size === 0
                                ? "grid-cols-1"
                                : remoteStreams.size === 1
                                    ? "grid-cols-2"
                                    : remoteStreams.size <= 3
                                        ? "grid-cols-2 lg:grid-cols-3"
                                        : "grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                        }`}
                    >
                        <Card className="relative overflow-hidden bg-gray-900 border-gray-900">
                            <video 
                                ref={selfVideoRef}
                                autoPlay
                                playsInline
                                controls={false}
                                muted
                                className="w-full h-full object-cover aspect-video"
                            />
                            <div className="absolute bottom-2 left-2">
                                <Badge className="bg-blue-600 text-white">You</Badge>
                            </div>
                        </Card>
    
                        {Array.from(remoteStreams.entries()).map(([userId, remoteStream]) => (
                            <div key={userId} className="relative">
                                <VideoPlayer stream={remoteStream} />
                                <div className="absolute bottom-2 left-2">
                                    <Badge variant="secondary" className="bg-gray-800 text-gray-200">
                                        Participant
                                    </Badge>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
            
            <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2">
                <Card className="bg-gray-900/95 backdrop-blur border-gray-700 p-4">
                    <div className="flex items-center gap-4">
                        <Button
                            variant="ghost"
                            size="lg"
                            className="h-12 w-12 rounded-full bg-gray-800 hover:bg-gray-700 text-white"
                        >
                            <Mic className="h-5 w-5" />
                        </Button>
                        <Button
                            variant="ghost"
                            size="lg"
                            className="h-12 w-12 rounded-full bg-gray-800 hover:bg-gray-700 text-white"
                        >
                            <Video className="h-5 w-5" />
                        </Button>
                        <Button
                            onClick={leaveRoom}
                            size="lg"
                            className="h-12 px-6 bg-red-700 hover:bg-red-800 text-white rounded-full"
                        >
                            <PhoneOff className="h-5 w-5" />
                            End Meeting
                        </Button>
                    </div>
                </Card>
            </div>
        </div>
    )
}
