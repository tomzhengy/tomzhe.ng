"use client";

import { useState } from "react";
import Tooltip from "../ui/Tooltip";
import SketchIcon from "../sketch/SketchIcon";

export default function SocialLinks() {
	const email = "tomzheng1012@gmail.com";
	const [emailCopied, setEmailCopied] = useState(false);

	const handleEmailClick = async () => {
		try {
			await navigator.clipboard.writeText(email);
			setEmailCopied(true);
			setTimeout(() => setEmailCopied(false), 2000);
		} catch (err) {
			console.error("Failed to copy email:", err);
		}
	};

	return (
		<div className="social-links flex items-center gap-4 mb-3">
			<a
				href="https://x.com/tomzheng"
				target="_blank"
				rel="noopener noreferrer"
				aria-label="X (Twitter) Profile"
			>
				<SketchIcon
					name="twitter"
					className="opacity-70 hover:opacity-100 transition-opacity"
				/>
			</a>
			<span className="opacity-50">/</span>
			<a
				href="https://github.com/tomzhengy"
				target="_blank"
				rel="noopener noreferrer"
				aria-label="GitHub Profile"
			>
				<SketchIcon
					name="github"
					className="opacity-70 hover:opacity-100 transition-opacity"
				/>
			</a>
			<span className="opacity-50">/</span>
			<a
				href="https://linkedin.com/in/tomzhengy"
				target="_blank"
				rel="noopener noreferrer"
				aria-label="LinkedIn Profile"
			>
				<SketchIcon
					name="linkedin"
					className="opacity-70 hover:opacity-100 transition-opacity"
				/>
			</a>
			<span className="opacity-50">/</span>
			<Tooltip text={emailCopied ? "copied!" : "copy"}>
				<button
					type="button"
					onClick={handleEmailClick}
					aria-label="Copy Email"
					className="bg-transparent border-0 p-0 cursor-pointer"
				>
					<SketchIcon
						name="mail"
						className="opacity-70 hover:opacity-100 transition-opacity"
					/>
				</button>
			</Tooltip>
		</div>
	);
}
