package com.x.biz;
import org.springframework.stereotype.Service;
@Service
public class CardPayService implements PayGate {
    private final BizMapper bizMapper;
    public Object pay() { return bizMapper.selectList(); }
}
