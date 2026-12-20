package com.x.biz.common;
import org.springframework.stereotype.Service;
@Service
public class CommonService {
    private final CommonMapper commonMapper;
    public Object codes() { return commonMapper.selectCodes(); }
    public Object names() { return commonMapper.selectOrdNames(); }
    public Object log() { return commonMapper.insertUseLog(); }
}
