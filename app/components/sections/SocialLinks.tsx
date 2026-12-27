"use client";

import { useState } from "react";
import Tooltip from "../ui/Tooltip";
import SketchIcon from "../sketch/SketchIcon";

export default function SocialLinks({ sketch = false }: { sketch?: boolean }) {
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
				{sketch ? (
					<SketchIcon
						name="twitter"
						className="opacity-70 hover:opacity-100 transition-opacity"
					/>
				) : (
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						stroke="currentColor"
						fill="none"
						strokeWidth="1.5"
						strokeLinecap="round"
						strokeLinejoin="round"
						className="opacity-70 hover:opacity-100 transition-opacity"
					>
						<path d="M23 3a10.9 10.9 0 0 1-3.14 1.53 4.48 4.48 0 0 0-7.86 3v1A10.66 10.66 0 0 1 3 4s-4 9 5 13a11.64 11.64 0 0 1-7 2c9 5 20 0 20-11.5a4.5 4.5 0 0 0-.08-.83A7.72 7.72 0 0 0 23 3z"></path>
					</svg>
				)}
			</a>
			<span className="opacity-50">/</span>
			<a
				href="https://github.com/tomzhengy"
				target="_blank"
				rel="noopener noreferrer"
				aria-label="GitHub Profile"
			>
				{sketch ? (
					<SketchIcon
						name="github"
						className="opacity-70 hover:opacity-100 transition-opacity"
					/>
				) : (
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						stroke="currentColor"
						fill="none"
						strokeWidth="1.5"
						strokeLinecap="round"
						strokeLinejoin="round"
						className="opacity-70 hover:opacity-100 transition-opacity"
					>
						<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"></path>
					</svg>
				)}
			</a>
			<span className="opacity-50">/</span>
			<a
				href="https://linkedin.com/in/tomzhengy"
				target="_blank"
				rel="noopener noreferrer"
				aria-label="LinkedIn Profile"
			>
				{sketch ? (
					<SketchIcon
						name="linkedin"
						className="opacity-70 hover:opacity-100 transition-opacity"
					/>
				) : (
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						stroke="currentColor"
						fill="none"
						strokeWidth="1.5"
						strokeLinecap="round"
						strokeLinejoin="round"
						className="opacity-70 hover:opacity-100 transition-opacity"
					>
						<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"></path>
						<rect x="2" y="9" width="4" height="12"></rect>
						<circle cx="4" cy="4" r="2"></circle>
					</svg>
				)}
			</a>
			<span className="opacity-50">/</span>
			<Tooltip text={emailCopied ? "copied!" : "copy"}>
				<button
					type="button"
					onClick={handleEmailClick}
					aria-label="Copy Email"
					className="bg-transparent border-0 p-0 cursor-pointer"
				>
					{sketch ? (
						<SketchIcon
							name="mail"
							className="opacity-70 hover:opacity-100 transition-opacity"
						/>
					) : (
						<svg
							xmlns="http://www.w3.org/2000/svg"
							width="20"
							height="20"
							viewBox="0 0 24 24"
							stroke="currentColor"
							fill="none"
							strokeWidth="1.5"
							strokeLinecap="round"
							strokeLinejoin="round"
							className="opacity-70 hover:opacity-100 transition-opacity"
						>
							<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
							<polyline points="22,6 12,13 2,6"></polyline>
						</svg>
					)}
				</button>
			</Tooltip>
		</div>
	);
}
