use std::env;
use std::path::PathBuf;
use std::process::Command;

fn emit_build_metadata() {
    println!("cargo:rerun-if-changed=../.git/HEAD");
    println!("cargo:rerun-if-changed=../.git/packed-refs");

    let git_sha = Command::new("git")
        .args(["rev-parse", "--short=7", "HEAD"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "local".to_string());
    println!("cargo:rustc-env=RACOON_GIT_SHA={}", git_sha);

    let build_date = Command::new("date")
        .args(["-u", "+%Y-%m-%d"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "unknown".to_string());
    println!("cargo:rustc-env=RACOON_BUILD_DATE={}", build_date);
}

fn main() {
    emit_build_metadata();

    #[cfg(target_os = "macos")]
    compile_macos_voice_bridge();

    tauri_build::build()
}

#[cfg(target_os = "macos")]
fn compile_macos_voice_bridge() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let swift_src = manifest_dir.join("swift/voice_bridge.swift");
    let pdf_swift_src = manifest_dir.join("swift/pdf_bridge.swift");
    println!("cargo:rerun-if-changed={}", swift_src.display());
    println!("cargo:rerun-if-changed={}", pdf_swift_src.display());

    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let lib_path = out_dir.join("libracoon_voice.a");
    let pdf_lib_path = out_dir.join("libracoon_pdf.a");

    let arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_else(|_| "aarch64".to_string());
    let swift_arch = if arch == "aarch64" { "arm64" } else { "x86_64" };
    let target = format!("{}-apple-macosx13.0", swift_arch);

    for (src, out, label) in [
        (&swift_src, &lib_path, "voice_bridge.swift"),
        (&pdf_swift_src, &pdf_lib_path, "pdf_bridge.swift"),
    ] {
        let status = Command::new("swiftc")
            .args([
                "-O",
                "-emit-library",
                "-static",
                "-parse-as-library",
                "-target",
                &target,
                "-o",
            ])
            .arg(out)
            .arg(src)
            .status()
            .unwrap_or_else(|e| panic!("failed to invoke swiftc for {}: {}", label, e));

        if !status.success() {
            panic!("swiftc failed compiling {}", src.display());
        }
    }

    println!("cargo:rustc-link-search=native={}", out_dir.display());
    println!("cargo:rustc-link-lib=static=racoon_voice");
    println!("cargo:rustc-link-lib=static=racoon_pdf");

    // System Swift runtime & Apple frameworks
    println!("cargo:rustc-link-search=native=/usr/lib/swift");
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");

    // Also add Xcode toolchain swift/macosx search path if present
    if let Ok(output) = Command::new("xcrun")
        .args(["--find", "swiftc"])
        .output()
    {
        if output.status.success() {
            let swiftc_path = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if let Some(toolchain_usr) = PathBuf::from(swiftc_path)
                .parent()
                .and_then(|p| p.parent())
            {
                let swift_lib = toolchain_usr.join("lib/swift/macosx");
                if swift_lib.exists() {
                    println!("cargo:rustc-link-search=native={}", swift_lib.display());
                }
            }
        }
    }

    for fw in [
        "Speech",
        "AVFoundation",
        "AVFAudio",
        "CoreMedia",
        "CoreAudio",
        "Foundation",
        "PDFKit",
        "CoreGraphics",
        "ImageIO",
        "AppKit",
    ] {
        println!("cargo:rustc-link-lib=framework={}", fw);
    }
}
