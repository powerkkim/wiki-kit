package com.x.biz;
import org.springframework.stereotype.Service;
@Service
public class OneGateService implements OneGate {
    private final BizMapper bizMapper;
    public Object run() { return bizMapper.selectList(); }
}
