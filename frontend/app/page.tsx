'use client'

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowRight, Plus, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const Home = () => {
    const [newRoomId, setNewRoomId] = useState('');
    const router = useRouter();

    useEffect(() => {
        setNewRoomId(Math.random().toString(36).substring(2, 11));
    }, [])
    
    return (
        <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 flex items-center justify-center p-4">
            <div className="w-full max-w-md space-y-8">
                <div className="text-center space-y-4">
                    <div className="flex justify-center">
                        <div className="bg-blue-100 p-3 rounded-full">
                            <Video className="h-8 w-8 text-blue-600" />
                        </div>
                    </div>
                    <div>
                        <h1 className="text-3xl font-bold text-gray-900 text-balance">Welcome to MeetApp</h1>
                        <p className="text-gray-600 mt-2">Connect with anyone, anywhere</p>
                    </div>
                </div>

                <div className="space-y-4">
                    <Card className="border-2 border-blue-100 hover:border-blue-200 transition-colors">
                        <CardHeader className="pb-3">
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Plus className="h-5 w-5 text-blue-600" />
                                Start New Meeting
                            </CardTitle>
                            <CardDescription>Create an instant meeting room</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg">
                                <span className="text-sm text-gray-600">Meeting ID:</span>
                                <Badge variant="secondary" className="font-mono">
                                    {newRoomId}
                                </Badge>
                            </div>
                            <Button
                                disabled={!newRoomId}
                                onClick={() => router.push(`/${newRoomId}`)}
                                className="w-full bg-blue-600 hover:bg-blue-700"
                                size="lg"
                            >
                                Start Meeting
                                <ArrowRight className="ml-2 h-4 w-4" />
                            </Button>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}

export default Home;
