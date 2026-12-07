use url::Url;

#[derive(Debug)]
pub struct HttpUrl {
    pub(crate) protocol: String,
    pub(crate) host: String,
    pub(crate) hostname: String,
    pub(crate) port: u16,  // 使用 Option<u16> 更准确地表示端口
    pub(crate) origin: String,
    pub(crate) href: String,
    pub(crate) pathname: String,
}

pub fn parse_url(url_str: &str) -> Result<HttpUrl, url::ParseError> {
    let url = Url::parse(url_str)?;
    let protocol = url.scheme().to_string();
    let hostname = url.host_str().ok_or(url::ParseError::EmptyHost)?.to_string();

    let port = match url.port() {
        Some(value) => value,
        None => {
            if protocol == "https" {
                443
            } else {
                80
            }
        }
    };

    let pathname = url.path();
    let host = format!("{}{}", hostname, port);
    let origin = format!("{}://{}{}", protocol, host, port);

    Ok(HttpUrl {
        protocol,
        host,
        hostname,
        port,
        origin,
        pathname: String::from(pathname),
        href: url.to_string(),
    })
}

pub fn is_url(input: &str) -> bool {
    match Url::parse(input) {
        Ok(_) => true,
        Err(_) => false,
    }
}