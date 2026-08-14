'use client'
import Image from 'next/image';
import React from 'react';

function LoginNavbar() {
    return (
        <nav className="fixed top-0 left-0 right-0 z-50 bg-transparent">
            {/* NDC color stripe */}
            <div className="flex h-1">
                <div className="flex-1 bg-red-600"></div>
                <div className="flex-1 bg-white"></div>
                <div className="flex-1 bg-green-600"></div>
                <div className="flex-1 bg-black"></div>
            </div>

            <div className="max-w-7xl mx-auto px-4 sm:px-6">
                <div className="flex items-center justify-between h-14">
                    {/* Left: Logo + Brand */}
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-white shadow-sm flex items-center justify-center overflow-hidden">
                            <Image
                                src="/NDC-Logo.png"
                                alt="NDC"
                                className="w-7 h-7 object-contain"
                                width={40}
                                height={40}
                            />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-white font-bold text-sm leading-tight tracking-wide">
                                NDC
                            </span>
                            <span className="text-green-300 text-[10px] leading-tight uppercase tracking-wider">
                                Results Portal
                            </span>
                        </div>
                    </div>

                    {/* Right: Help link */}
                    <a
                        href="#"
                        className="text-green-200 hover:text-white text-xs font-medium transition-colors flex items-center gap-1.5"
                    >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        Need Help?
                    </a>
                </div>
            </div>
        </nav>
    );
}

export default LoginNavbar;