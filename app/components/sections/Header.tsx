"use client";

import { ComponentType } from "react";
import Link from "next/link";
import Tooltip from "../ui/Tooltip";

interface HeaderProps {
	ThemeToggleComponent: ComponentType;
	currentPage?: "home" | "investing" | "thoughts" | "photography" | "health";
	// set on subdomains, where the main pages live on another host
	base?: string;
}

export default function Header({
	ThemeToggleComponent,
	currentPage,
	base = "",
}: HeaderProps) {
	return (
		<div className="flex items-center justify-between mb-8 h-8 w-full">
			{/* Navigation links */}
			<div className="header-nav flex gap-6 text-lg">
				<Link
					href={`${base}/`}
					className={`opacity-85 hover:opacity-100 transition-opacity ${currentPage === "home" ? "underline" : "hover:underline"}`}
				>
					Tom Zheng
				</Link>
				<Link
					href={`${base}/investing`}
					className={`opacity-85 hover:opacity-100 transition-opacity ${currentPage === "investing" ? "underline" : "hover:underline"}`}
				>
					Investing
				</Link>
				<Tooltip text="coming soon!">
					<span className="opacity-85 hover:opacity-100 transition-opacity hover:underline cursor-pointer">
						Thoughts
					</span>
				</Tooltip>
			</div>

			{/* Theme toggle */}
			<div className="min-w-[24px] min-h-[24px] flex justify-end opacity-85 hover:opacity-100 transition-all">
				<ThemeToggleComponent />
			</div>
		</div>
	);
}
